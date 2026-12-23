import { IdbStore, migrate } from './store.mjs'
import { EventTable, SOURCE, SOURCE_NAMES, mergeEvents } from './events.mjs'
import { Dictionaries, EXTRAS, BLOCK, extraKey } from './dict.mjs'
import { JobRunner } from './jobs.mjs'
import { LRU } from './lru.mjs'
import { LocalClock, resolvePeriod, DAY } from './time.mjs'
import { createClient } from './net.mjs'
import { historyJob, detailsJob, realName } from './import-statsfm.mjs'
import { filesJob, stageRows, parseHistory, unzip, isHistoryFile, logRows, linkRow } from './import-files.mjs'
import { buildGenreIndex, genresOfArtists, Neighbours } from './genres.mjs'
import { firstSeen } from './aggregate.mjs'
import { genreDiscovery } from './dna.mjs'
import { SigError } from './errors.mjs'

export const MIGRATIONS = [
  { name: 'first layout', up: async () => [{ store: 'meta', key: 'created', value: Date.now() }, { store: 'meta', key: 'device', value: { zone: Intl.DateTimeFormat().resolvedOptions().timeZone } }] },
  { name: 'popularity below zero means unknown', up: async store => (await store.entries('dict')).filter(([, rows]) => rows.some(r => r.p < 0)).map(([key, rows]) => ({ store: 'dict', key, value: rows.map(r => r.p < 0 ? { ...r, p: null } : r) })) },
  { name: 'placeholder names mean unknown', up: async store => (await store.entries('dict')).filter(([, rows]) => rows.some(r => r.n && !realName(r.n))).map(([key, rows]) => ({ store: 'dict', key, value: rows.map(r => r.n && !realName(r.n) ? { ...r, n: null } : r) })) },
  { name: 'details nothing uses move out of memory', up: async store => { const ops = []; for (const [name, fields] of Object.entries(EXTRAS)) for (const [key, rows] of await store.entries('dict', name + ':')) { const extra = {}, b = +key.split(':')[1], slim = rows.map((r, i) => { const x = {}, keep = {}; for (const [k, v] of Object.entries(r)) if (fields.includes(k)) { if (v != null) x[k] = v } else keep[k] = v; if (Object.keys(x).length) extra[b * BLOCK + i] = x; return keep }); if (Object.keys(extra).length) ops.push({ store: 'dict', key, value: slim }, { store: 'dict', key: extraKey(name, b), value: extra }) } return ops } },
]

/**
 * Owns the data and everything derived from it. Runs in a worker inside Spotify and directly in tests.
 * Anything derived is cached under the data revision, so a change to the history can never show an old answer.
 */
export class Engine {
  constructor({ store, fetch = globalThis.fetch?.bind(globalThis), emit = () => {}, now = Date.now, packedGenres = async () => null, client }) {
    Object.assign(this, { store, emit, now, packedGenres })
    this.table = new EventTable(0); this.dict = new Dictionaries(); this.rev = 0; this.cache = new LRU(24); this.derived = new Map(); this.timing = new Map()
    this.client = client ?? createClient({ fetch, now })
    const engine = this
    this.jobs = new JobRunner({ store, now, emit: job => emit('job', job), handlers: { history: historyJob({ client: this.client, engine, now }), details: detailsJob({ client: this.client, engine }), files: filesJob({ store, engine, now }) } })
  }
  static async open(options = {}) {
    const e = new Engine({ ...options, store: options.store ?? await IdbStore.open() })
    await migrate(e.store, options.migrations ?? MIGRATIONS, { log: m => e.emit('migrated', m) })
    e.dict = await Dictionaries.load(e.store)
    e.table = EventTable.fromChunks((await e.store.entries('events')).map(x => x[1]))
    e.interrupted = await e.jobs.recover()
    return e
  }
  /** Called after new data is safely stored. */
  commit(table) {
    if (table) this.table = table
    this.dict.saved(); this.rev++; this.cache.clear(); this.derived.clear()
    this.emit('data', { rev: this.rev })
  }
  time(name, f) {
    const t = performance.now(), done = v => { const ms = performance.now() - t, s = this.timing.get(name) ?? { runs: 0, total: 0, max: 0, last: 0 }; s.runs++; s.total += ms; s.last = ms; s.max = Math.max(s.max, ms); this.timing.set(name, s); return v }, r = f()
    return r?.then ? r.then(done) : done(r)
  }
  cached(key, f) {
    const k = `${this.rev}|${key}`, hit = this.cache.get(k)
    if (hit !== undefined) return hit
    const v = this.time(key.split('|')[0], f)
    if (v?.then) v.catch(() => this.cache.map.delete(k))
    return this.cache.set(k, v)
  }
  /** Gives memory back while nobody is asking: cached answers and lookup tables are quick to make again. The history itself stays. */
  trim() { this.cache.clear(); this.derived.clear(); this.dict.trim() }
  once(key, f) { if (!this.derived.has(key)) this.derived.set(key, this.time(key, f)); return this.derived.get(key) }

  countSource(bit) { let n = 0; for (let i = 0; i < this.table.n; i++) if (this.table.src[i] & bit) n++; return n }
  get first() { return this.once('firstSeen', () => firstSeen(this.table, this.dict)) }
  get clock() { return this.once('clock', () => new LocalClock(this.table.end[0] ?? this.now(), Math.max(this.now(), this.table.end[this.table.n - 1] ?? 0))) }

  /** Genre list, likeness and membership. The likeness table is slow to build, so it is stored and rebuilt only when the scan changes. */
  async loadGenres() {
    const meta = await this.store.get('genres', 'meta')
    if (!meta) return null
    if (!this.genreIndex) {
      let index = await this.store.get('genres', 'index')
      if (!index || index.n !== meta.rows.length || index.stamp !== meta.stamp || index.layout !== 2) {
        const packed = await this.packedGenres()
        if (!packed?.size) return null
        index = { ...await this.time('genreIndex', () => buildGenreIndex(meta.rows, packed)), stamp: meta.stamp, layout: 2 }
        if (!index.scanned) return null                // no scanned genre matches the map: don't store an empty answer
        await this.store.batch([{ store: 'genres', key: 'index', value: { ...index, nbr: index.nbr.pack() } }])
      } else index.nbr = new Neighbours(index.nbr)
      this.genreIndex = index; this.genreMeta = meta.rows
    }
    return this.once('genresOf', async () => {
      const key = `of:${meta.stamp}`, saved = await this.store.get('derived', key), count = this.dict.artists.rows.length, ids = this.dict.artists.idCount
      let of = saved?.count === count && saved.ids === ids ? saved.of : null
      if (!of) { const packed = await this.packedGenres(); of = await genresOfArtists(this.dict.artists, meta.rows, packed); this.dict.artists.trim(); await this.store.batch([{ store: 'derived', key, value: { count, ids, of } }]) }
      return { size: this.genreIndex.size, nbr: this.genreIndex.nbr, of, meta: this.genreMeta, artists: this.genreIndex.artists, scanned: this.genreIndex.scanned }
    })
  }
  async setGenres(rows, stamp) { this.genreIndex = null; this.derived.delete('genresOf'); await this.store.batch([{ store: 'genres', key: 'meta', value: { rows, stamp } }, { store: 'genres', key: 'index', del: true }]); this.rev++; this.cache.clear(); this.emit('data', { rev: this.rev }) }

  async context() {
    const genres = await this.loadGenres()
    return { table: this.table, dict: this.dict, clock: this.clock, first: this.first, genres, genreFirst: genres && this.once('genreFirst', () => genreDiscovery(genres.of, this.first.artists, genres.size.length)) }
  }
  period(p) { return resolvePeriod(p, this.now()) }

  // ---------- bringing data in
  async importFiles(files) {
    const rows = [], left = { podcast: 0, unusable: 0 }, names = []
    for (const f of files) {
      const parts = /\.zip$/i.test(f.name) ? await unzip(f.buffer, isHistoryFile) : [{ name: f.name, text: f.text ?? new TextDecoder().decode(f.buffer) }]
      for (const p of parts) { const r = parseHistory(p.text); names.push(p.name.split('/').pop()); for (const x of r.rows) rows.push(x); left.podcast += r.left.podcast; left.unusable += r.left.unusable }
    }
    if (!names.length) throw new SigError('bad_file', 'No listening history files were found in there')
    return this.jobs.start('files', await stageRows(this.store, rows, { names, left, source: 'files' }))
  }
  /** Adds plays logged on this Mac since the last time. Small and quick, so it is one direct write. */
  async addLog(plays) {
    const since = (await this.store.get('meta', 'log:until')) ?? 0, fresh = logRows(plays).filter(r => r.end > since)
    if (!fresh.length) return { added: 0, merged: 0, repeated: 0 }
    const m = mergeEvents(this.table, fresh.map(r => linkRow(r, this.dict)))
    await this.store.batch([...m.table.chunks(m.months).map(([key, value]) => ({ store: 'events', key, value })), ...this.dict.ops(), { store: 'meta', key: 'log:until', value: Math.max(...fresh.map(r => r.end)) }])
    this.commit(m.table)
    return m.report
  }

  /** What is known, where it came from, and what is missing. */
  async completeness() {
    const { table, dict } = this, sources = Object.fromEntries(Object.values(SOURCE).map(b => [SOURCE_NAMES[b], { plays: 0, first: null, last: null }])), T = dict.tracks.rows, A = dict.artists.rows, L = dict.albums.rows
    let several = 0, noLength = 0, byName = 0
    for (let i = 0; i < table.n; i++) {
      const s = table.src[i]
      if (s & (s - 1)) several++
      if (table.fl[i] & 8) noLength++
      if (table.fl[i] & 16) byName++
      for (const b of [1, 2, 4, 8]) if (s & b) { const x = sources[SOURCE_NAMES[b]]; x.plays++; x.first ??= table.end[i]; x.last = table.end[i] }
    }
    const share = (rows, f) => rows.length ? rows.filter(f).length / rows.length : null, fm = await this.store.get('meta', 'source:statsfm'), genres = await this.loadGenres(), silent = this.silences()
    return { plays: table.n, first: table.n ? table.end[0] : null, last: table.n ? table.end[table.n - 1] : null, sources, several, noLength, byName, songs: T.length, artists: A.length, albums: L.length, statsfm: fm ?? null, files: (await this.store.get('meta', 'source:files')) ?? null,
      known: { songNames: share(T, r => r.n), songLengths: share(T, r => r.d), songIds: share(T, r => r.s?.length), artistNames: share(A, r => r.n), artistPopularity: share(A, r => r.p != null), artistIds: share(A, r => r.s?.length), artistGenres: genres ? share(genres.of, x => x?.length) : null, albumDates: share(L, r => r.rd) }, genres: genres ? { scanned: genres.scanned, total: genres.size.length } : null, silent }
  }
  /** Stretches of two weeks or more without any play. They may be real breaks or missing data; the history can't tell which. */
  silences(min = 14 * DAY) { const out = [], { table } = this; for (let i = 1; i < table.n; i++) if (table.end[i] - table.end[i - 1] >= min) out.push([table.end[i - 1], table.end[i]]); return out }
}
