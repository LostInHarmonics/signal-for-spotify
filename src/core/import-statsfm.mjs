import { SOURCE, mergeEvents } from './events.mjs'
import { SigError } from './errors.mjs'
import { extraOps } from './dict.mjs'

const API = 'https://api.stats.fm/api/v1', PAGE = 10000, LOOKUP = 500
const monthStart = (y, m) => Date.UTC(y, m, 1)

const windows = (from, to) => {
  const d = new Date(from), out = []
  for (let y = d.getUTCFullYear(), m = d.getUTCMonth(); monthStart(y, m) < to; m++) out.push([Math.max(from, monthStart(y, m)), Math.min(to, monthStart(y, m + 1))])
  return out
}

/** One stats.fm play as a history row. Rows without a song or a usable time are counted, not guessed. */
export function rowFrom(x, dict) {
  const end = Date.parse(x.endTime)
  if (!Number.isFinite(end) || x.trackId == null) return null
  const ar = (x.artistIds ?? []).map(f => dict.artists.upsert({ f })), al = x.albumId == null ? null : dict.albums.upsert({ f: x.albumId })
  return { end, ms: Number.isFinite(x.playedMs) ? x.playedMs : null, tr: dict.tracks.upsert({ f: x.trackId, n: realName(x.trackName), ar: ar.length ? ar : null, al }), src: SOURCE.statsfm, fl: 0 }
}

/**
 * Reads every play from a public stats.fm profile, a month at a time, newest settings last.
 * engine: { dict, table, setTable }. params: { user, since? }. With `since` only newer plays are read (the daily top-up).
 */
export const historyJob = ({ client, engine, now = Date.now }) => ({
  async step(job, { signal, note }) {
    const base = `${API}/users/${encodeURIComponent(job.params.user)}`, ask = path => client.get(base + path, { signal, onRetry: r => note(`stats.fm is busy, trying again in ${Math.ceil(r.delay / 1000)} s`) })
    if (!job.cursor) {
      const first = job.params.since ?? Date.parse((await ask('/streams?limit=1&order=asc')).items?.[0]?.endTime)
      if (!Number.isFinite(first)) throw new SigError('no_history', 'This stats.fm profile shares no plays. Check that its streams are public.')
      const list = windows(first, now() + 6e4)
      return { cursor: { list, at: 0, got: 0, skipped: 0, added: 0, merged: 0, repeated: 0 }, total: list.length, done: 0, note: 'Starting' }
    }
    const c = { ...job.cursor }
    if (c.at >= c.list.length) {
      const life = await ask('/streams/stats?range=lifetime'), expected = life.items?.count ?? null, have = engine.countSource(SOURCE.statsfm)
      return { finished: true, result: { added: c.added, merged: c.merged, repeated: c.repeated, skipped: c.skipped, have, expected }, note: '',
        ops: [{ store: 'meta', key: 'source:statsfm', value: { at: now(), expected, expectedMin: life.items ? Math.round(life.items.durationMs / 6e4) : null, have, skipped: c.skipped, repeated: job.params.since ? null : c.repeated, minimumMs: 30000 } }] }
    }
    const [from, to] = c.list[c.at], { items } = await ask(`/streams?after=${from}&before=${to}&limit=${PAGE}`)
    if (!Array.isArray(items)) throw new SigError('bad_response', 'stats.fm sent an unexpected answer', { retryable: true })
    if (items.length >= PAGE && to - from > 36e5) {          // a very full month: cut it in two and read each half
      const mid = Math.floor((from + to) / 2)
      c.list = [...c.list.slice(0, c.at), [from, mid], [mid, to], ...c.list.slice(c.at + 1)]
      return { cursor: c, total: c.list.length, done: c.at }
    }
    const rows = items.map(x => rowFrom(x, engine.dict)).filter(Boolean), m = mergeEvents(engine.table, rows)
    c.at++; c.got += items.length; c.skipped += items.length - rows.length; c.added += m.report.added; c.merged += m.report.merged; c.repeated += m.report.repeated
    return { cursor: c, done: c.at, total: c.list.length, note: new Date(from).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      ops: [...m.table.chunks(m.months).map(([key, value]) => ({ store: 'events', key, value })), ...engine.dict.ops()], committed: () => engine.commit(m.table) }
  },
})

/** stats.fm writes "Unknown track name" where it has no name. That is missing information, not a title. */
export const realName = n => typeof n === 'string' && n.trim() && !/^unknown (track|artist|album)( name)?$/i.test(n.trim()) ? n : null
const score = p => p >= 0 && p <= 100 ? p : null      // stats.fm uses -1 for "unknown"
const day = ms => ms == null ? null : new Date(ms).toISOString().slice(0, 10)
const cover = u => u?.includes('mzstatic') ? u.replace(/\/\d+x\d+bb/, '/300x300bb') : u

/** Fills in names, lengths, release dates, popularity and Spotify ids for everything the history mentions. */
export const detailsJob = ({ client, engine }) => {
  const kinds = [
    ['tracks', x => ({ f: x.id, n: realName(x.name), s: x.externalIds?.spotify, d: x.durationMs, p: score(x.spotifyPopularity) }), x => ({ ex: x.explicit || null })],
    ['artists', x => ({ f: x.id, n: realName(x.name), s: x.externalIds?.spotify, p: score(x.spotifyPopularity), im: x.image }), x => ({ fo: x.followers, g: x.genres?.length ? x.genres : null })],
    ['albums', x => ({ f: x.id, n: realName(x.name), s: x.externalIds?.spotify, rd: day(x.releaseDate), im: cover(x.image) }), x => ({ tt: x.totalTracks, ty: x.type, lb: x.label })],
  ]
  const needs = r => r.f != null && !r.x
  return {
    async step(job, { signal, note }) {
      const left = kinds.map(([k]) => engine.dict[k].rows.reduce((s, r) => s + (needs(r) ? 1 : 0), 0)), todo = left.reduce((a, b) => a + b, 0), total = job.total ?? todo
      const k = left.findIndex(n => n > 0)
      if (k < 0) return { finished: true, done: total, total, result: { looked: total }, note: '' }
      const [name, shape, extra] = kinds[k], table = engine.dict[name], pick = []
      for (let i = 0; i < table.rows.length && pick.length < LOOKUP; i++) if (needs(table.rows[i])) pick.push(i)
      const { items = [] } = await client.get(`${API}/${name}/list?ids=${pick.map(i => table.rows[i].f).join(',')}`, { signal, onRetry: r => note(`stats.fm is busy, trying again in ${Math.ceil(r.delay / 1000)} s`) })
      const found = new Map(items.map(x => [x.id, x]))
      // x: 1 = looked up, 2 = stats.fm no longer has it, so its details stay unknown
      for (const i of pick) { const x = found.get(table.rows[i].f); table.fill(i, x ? { ...shape(x), x: 1 } : { x: 2 }) }
      return { done: Math.max(0, total - todo + pick.length), total, note: `Looking up ${name === 'tracks' ? 'songs' : name}`, ops: [...engine.dict.ops(), ...await extraOps(engine.store, name, pick.filter(i => found.has(table.rows[i].f)).map(i => [i, extra(found.get(table.rows[i].f))]))], committed: () => engine.commit() }
    },
  }
}
