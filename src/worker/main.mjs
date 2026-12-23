import { Engine } from '../core/engine.mjs'
import { createApi } from './api.mjs'
import { toSigError, SigError } from '../core/errors.mjs'

/** The worker: opens the data once, answers numbered requests, sends progress, and can be told to stop any of them. */
const running = new Map()
let ready = null, api = null
const post = (m, transfer) => self.postMessage(m, transfer)

/** Artist lists from the genre scan. They belong to the Every Noise tab's own database, which is only ever read here. */
async function packedGenres() {
  const known = await indexedDB.databases?.()
  if (known && !known.some(d => d.name === 'lab')) return null
  const db = await new Promise((ok, no) => { const r = indexedDB.open('lab'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onupgradeneeded = () => { r.transaction.abort(); ok(null) } })
  if (!db) return null
  if (!db.objectStoreNames.contains('genres')) { db.close(); return null }
  const store = () => db.transaction('genres').objectStore('genres'), size = await new Promise((ok, no) => { const q = store().count(); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) })
  return { size, each: f => new Promise((ok, no) => { const q = store().openCursor(); q.onerror = () => { db.close(); no(q.error) }; q.onsuccess = () => { const c = q.result; if (!c) { db.close(); return ok() } f(c.key, c.value); c.continue() } }) }
}

/** After a quiet minute the engine keeps only the history itself. */
let quiet = 0
const rest = () => { clearTimeout(quiet); quiet = setTimeout(async () => { if (running.size || !ready) return; const e = await ready.catch(() => null); if (e && !e.jobs.live.size && !running.size) e.trim() }, 60000) }

async function open() {
  const engine = await Engine.open({ emit: (event, data) => post({ event, data }), packedGenres })
  api = createApi(engine, { reopen: async () => { engine.store.close(); ready = open(); await ready; post({ event: 'data', data: { rev: 0 } }) } })
  return engine
}

self.onmessage = async ({ data: { id, method, params, stop } }) => {
  if (stop) { running.get(stop)?.abort(); return }
  const abort = new AbortController()
  running.set(id, abort)
  const t = performance.now()
  try {
    await (ready ??= open())
    if (!Object.hasOwn(api, method)) throw new SigError('unknown_method', `The engine has no “${method}”`)
    const value = await api[method](params ?? {}, { signal: abort.signal, progress: p => post({ id, progress: p }) })
    post({ id, ok: true, value, ms: performance.now() - t })
  } catch (e) {
    if (!api) ready = null            // opening failed: let the next request try again
    post({ id, ok: false, error: toSigError(e).toJSON(), ms: performance.now() - t })
  } finally { running.delete(id); rest() }
}
