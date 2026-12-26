import { SigError } from './errors.mjs'

/**
 * Two stores with one interface: MemoryStore for tests, IdbStore for Spotify.
 * batch() is all-or-nothing, which is what checkpoints and migrations rely on.
 */
export const STORES = ['meta', 'dict', 'events', 'jobs', 'derived', 'genres', 'user', 'backup']
export const DB_NAME = 'signal-intelligence', DB_VERSION = 1

const clone = v => typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v))

export class MemoryStore {
  constructor() { this.data = new Map(STORES.map(s => [s, new Map()])); this.failAfter = Infinity; this.writes = 0 }
  async get(store, key) { const v = this.data.get(store).get(key); return v === undefined ? undefined : clone(v) }
  async keys(store, prefix = '') { return [...this.data.get(store).keys()].filter(k => k.startsWith(prefix)).sort() }
  async entries(store, prefix = '') { return Promise.all((await this.keys(store, prefix)).map(async k => [k, await this.get(store, k)])) }
  async batch(ops) {
    this.writes++
    if (this.writes > this.failAfter) throw new SigError('storage', 'Simulated storage failure')
    for (const o of ops) {
      const s = this.data.get(o.store)
      if (!s) throw new SigError('storage', `Unknown store ${o.store}`)
    }
    for (const o of ops) o.clear ? this.data.get(o.store).clear() : o.del ? this.data.get(o.store).delete(o.key) : this.data.get(o.store).set(o.key, clone(o.value))
  }
  close() {}
}

export class IdbStore {
  static async open(name = DB_NAME, idb = globalThis.indexedDB) {
    const db = await new Promise((ok, no) => {
      const r = idb.open(name, DB_VERSION)
      r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s) }
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(new SigError('storage', 'Could not open the database', { cause: r.error }))
      r.onblocked = () => no(new SigError('storage', 'Another copy of Spotify is holding the database', { retryable: true }))
    })
    const s = new IdbStore()
    s.db = db
    db.onversionchange = () => db.close()
    return s
  }
  read(store, f) {
    return new Promise((ok, no) => {
      const r = f(this.db.transaction(store, 'readonly').objectStore(store))
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(new SigError('storage', `Could not read ${store}`, { cause: r.error }))
    })
  }
  get(store, key) { return this.read(store, s => s.get(key)) }
  keys(store, prefix = '') { return this.read(store, s => s.getAllKeys(prefix ? IDBKeyRange.bound(prefix, prefix + '\uffff') : undefined)) }
  async entries(store, prefix = '') {
    const range = prefix ? IDBKeyRange.bound(prefix, prefix + '\uffff') : undefined
    const [k, v] = await Promise.all([this.read(store, s => s.getAllKeys(range)), this.read(store, s => s.getAll(range))])
    return k.map((key, i) => [key, v[i]])
  }
  batch(ops) {
    return new Promise((ok, no) => {
      const t = this.db.transaction([...new Set(ops.map(o => o.store))], 'readwrite')
      t.oncomplete = () => ok()
      t.onabort = t.onerror = () => no(new SigError('storage', t.error?.name === 'QuotaExceededError' ? 'There is no room left to save this' : 'Could not save', { cause: t.error }))
      try { for (const o of ops) { const s = t.objectStore(o.store); o.clear ? s.clear() : o.del ? s.delete(o.key) : s.put(o.value, o.key) } } catch (e) { t.abort(); no(new SigError('storage', 'Could not save', { cause: e })) }
    })
  }
  close() { this.db.close() }
}

/**
 * Data migrations. Each step returns the writes to make; the writes and the new version number are saved together,
 * after a copy of everything the step touches. A step that fails leaves the old data and version in place.
 */
export async function migrate(store, steps, { log = () => {}, context = {} } = {}) {
  let version = (await store.get('meta', 'schema')) ?? 0
  const goal = steps.length
  if (version > goal) throw new SigError('schema_newer', `This data was saved by a newer version (${version}); this one understands ${goal}`)
  while (version < goal) {
    const step = steps[version], id = `migration-${version + 1}`
    try {
      const ops = await step.up(store, context)
      const saved = []
      for (const o of ops) if (!o.clear) { const old = await store.get(o.store, o.key); if (old !== undefined) saved.push([o.store, o.key, old]) }
      if (saved.length) await store.batch([{ store: 'backup', key: id, value: { at: Date.now(), from: version, rows: saved } }])
      await store.batch([...ops, { store: 'meta', key: 'schema', value: version + 1 }])
      version++
      log({ migrated: version, name: step.name, rows: ops.length })
    } catch (e) {
      throw new SigError('migration_failed', `Update ${version + 1} (${step.name}) failed; your data is unchanged at version ${version}`, { cause: e, retryable: true })
    }
  }
  return version
}

/** Puts back what a migration replaced. */
export async function rollback(store, to) {
  const from = (await store.get('meta', 'schema')) ?? 0
  for (let v = from; v > to; v--) {
    const b = await store.get('backup', `migration-${v}`)
    await store.batch([...(b?.rows ?? []).map(([s, key, value]) => ({ store: s, key, value })), { store: 'meta', key: 'schema', value: v - 1 }])
  }
  return to
}
