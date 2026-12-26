/** Lookup tables for artists, albums and songs. Rows get small whole numbers that never change, so the history can refer to them cheaply. */
export const BLOCK = 1000
export const plain = s => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim()

export class Table {
  constructor(name) { this.name = name; this.rows = []; this.maps = {}; this.dirty = new Set() }
  nameKey(r) { return plain(r.n) }
  /** Lookup tables cost several MB each and most pages need none, so each is built the first time it is used and can be dropped again. */
  map(kind) { let m = this.maps[kind]; if (!m) { m = this.maps[kind] = new Map(); for (let i = 0; i < this.rows.length; i++) this.enter(m, kind, i) } return m }
  enter(m, kind, i) { const r = this.rows[i]; if (kind === 'id') { for (const s of r.s ?? []) if (!m.has(s)) m.set(s, i) } else if (kind === 'fm') { if (r.f != null) m.set(r.f, i) } else { const k = this.nameKey(r); if (k && !m.has(k)) m.set(k, i) } }
  get bySpotify() { return this.map('id') }
  get byFm() { return this.map('fm') }
  get byName() { return this.map('name') }
  index(i) { for (const k in this.maps) this.enter(this.maps[k], k, i) }
  trim() { this.maps = {} }
  get idCount() { let n = 0; for (const r of this.rows) n += r.s?.length ?? 0; return n }
  load(blocks) { this.rows = blocks.flat(); this.maps = {}; this.dirty.clear(); return this }
  /** Finds a row by id, or adds it. Known facts are filled in; a value we have is never replaced by a missing one. */
  upsert(r) {
    let i = (r.f != null ? this.byFm.get(r.f) : undefined)
    if (i === undefined) for (const s of r.s ?? []) { i = this.bySpotify.get(s); if (i !== undefined) break }
    if (i === undefined) { i = this.rows.push({ ...r, s: r.s ?? [] }) - 1; this.index(i); this.dirty.add(Math.floor(i / BLOCK)); return i }
    this.fill(i, r)
    return i
  }
  fill(i, r) {
    const old = this.rows[i]
    let change = false
    for (const [k, v] of Object.entries(r)) {
      if (v == null) continue
      if (k === 's') { for (const s of v) if (!old.s.includes(s)) { old.s.push(s); change = true } }
      else if (JSON.stringify(old[k]) !== JSON.stringify(v)) { old[k] = v; change = true }
    }
    if (change) { this.index(i); this.dirty.add(Math.floor(i / BLOCK)) }
  }
  /** Writes for the blocks that changed. They stay marked until saved() says the write succeeded. */
  ops() { return [...this.dirty].map(b => ({ store: 'dict', key: `${this.name}:${String(b).padStart(6, '0')}`, value: this.rows.slice(b * BLOCK, (b + 1) * BLOCK) })) }
}

/** Details nothing needs while running (followers, labels, tags...) are stored next to the rows and never loaded. */
export const EXTRAS = { artists: ['fo', 'g'], albums: ['tt', 'ty', 'lb'], tracks: ['ex'] }
export const extraKey = (name, block) => `extra:${name}:${String(block).padStart(6, '0')}`
/** Writes that add extra details for some rows. found: [[row number, { ... }]]. */
export async function extraOps(store, name, found) {
  const blocks = new Map()
  for (const [i, x] of found) { const b = Math.floor(i / BLOCK), keep = Object.fromEntries(Object.entries(x).filter(e => e[1] != null)); if (!Object.keys(keep).length) continue; if (!blocks.has(b)) blocks.set(b, (await store.get('dict', extraKey(name, b))) ?? {}); blocks.get(b)[i] = { ...blocks.get(b)[i], ...keep } }
  return [...blocks].map(([b, value]) => ({ store: 'dict', key: extraKey(name, b), value }))
}

/** Songs with the same title are kept apart unless the artist matches too. */
export class TrackTable extends Table {
  constructor(artists) { super('tracks'); this.artists = artists }
  nameKey(r) { const a = r.ar?.length ? this.artists.rows[r.ar[0]]?.n : r.an; return r.n ? plain(r.n) + '|' + plain(a) : '' }
}

export class Dictionaries {
  constructor() { this.artists = new Table('artists'); this.albums = new Table('albums'); this.tracks = new TrackTable(this.artists) }
  static async load(store) {
    const d = new Dictionaries()
    for (const t of d.all) t.load((await store.entries('dict', t.name + ':')).map(x => x[1]))
    return d
  }
  get all() { return [this.artists, this.albums, this.tracks] }
  ops() { return this.all.flatMap(t => t.ops()) }
  saved() { for (const t of this.all) t.dirty.clear() }
  trim() { for (const t of this.all) t.trim() }
}
