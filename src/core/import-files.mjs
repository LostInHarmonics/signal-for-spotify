import { SOURCE, FLAG, mergeEvents } from './events.mjs'
import { SigError } from './errors.mjs'
import { plain } from './dict.mjs'

/** Lists the files in a .zip and unpacks the ones asked for, using the browser's own inflate. */
export async function unzip(buffer, want) {
  const v = new DataView(buffer), u8 = new Uint8Array(buffer), out = []
  let e = buffer.byteLength - 22
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw new SigError('bad_file', 'This is not a readable .zip file')
  let p = v.getUint32(e + 16, true)
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new SigError('bad_file', 'This .zip file is damaged')
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + n))
    if (want(name)) {
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = u8.subarray(s, s + size)
      const text = method === 0 ? new TextDecoder().decode(raw) : method === 8 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : null
      if (text === null) throw new SigError('bad_file', `${name} uses a compression this can't read`)
      out.push({ name, text })
    }
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
  }
  return out
}

export const isHistoryFile = name => /(^|\/)(Streaming_History_Audio|endsong|StreamingHistory)[^/]*\.json$/i.test(name)

/** Recognizes both history formats Spotify sends. Podcasts and unusable lines are counted and left out. */
export function parseHistory(text) {
  let list
  try { list = JSON.parse(text) } catch (e) { throw new SigError('bad_file', 'This file is not valid JSON', { cause: e }) }
  if (!Array.isArray(list)) throw new SigError('bad_file', 'This is not a Spotify listening history file')
  const rows = [], left = { podcast: 0, unusable: 0 }
  for (const x of list) {
    if (x && 'ts' in x) {
      if (x.master_metadata_track_name == null) { x.episode_name != null || x.spotify_episode_uri || x.audiobook_title ? left.podcast++ : left.unusable++; continue }
      const end = Date.parse(x.ts)
      if (!Number.isFinite(end)) { left.unusable++; continue }
      rows.push({ end, ms: Number.isFinite(x.ms_played) ? x.ms_played : null, id: /^spotify:track:(\w{22})$/.exec(x.spotify_track_uri ?? '')?.[1] ?? null, name: x.master_metadata_track_name, artist: x.master_metadata_album_artist_name, album: x.master_metadata_album_album_name,
        fl: (x.skipped ? FLAG.skipped : 0) | (x.shuffle ? FLAG.shuffle : 0) | (x.offline ? FLAG.offline : 0), src: SOURCE.export })
    } else if (x && 'endTime' in x && 'trackName' in x) {
      const end = Date.parse(x.endTime.replace(' ', 'T') + 'Z')
      if (!Number.isFinite(end)) { left.unusable++; continue }
      rows.push({ end, ms: Number.isFinite(x.msPlayed) ? x.msPlayed : null, id: null, name: x.trackName, artist: x.artistName, album: null, fl: 0, src: SOURCE.account })
    } else left.unusable++
  }
  if (!rows.length && !left.podcast) throw new SigError('bad_file', 'No plays were found in this file')
  return { rows, left }
}

/** Turns a file row into a history row, creating the song and artist when they are new. */
export function linkRow(r, dict) {
  let tr = r.id ? dict.tracks.bySpotify.get(r.id) : undefined, fl = r.fl ?? 0
  if (tr === undefined && !r.id) { tr = dict.tracks.byName.get(plain(r.name) + '|' + plain(r.artist)); if (tr !== undefined) fl |= FLAG.byName }
  if (tr === undefined) {
    const find = (t, n) => n ? t.byName.get(plain(n)) ?? t.upsert({ n }) : null, a = r.artistId ? dict.artists.upsert({ s: [r.artistId], n: r.artist }) : find(dict.artists, r.artist)
    tr = dict.tracks.upsert({ n: r.name, s: r.id ? [r.id] : [], ar: a === null ? null : [a], an: r.artist ?? null, al: find(dict.albums, r.album) })
  }
  return { end: r.end, ms: r.ms, tr, src: r.src, fl }
}

const PART = 20000
const partKey = (key, i) => `import:${key}:${String(i).padStart(5, '0')}`

/** Saves the parsed rows first, in parts, so an import that is cut off can continue without the original files. Returns the job's params. */
export async function stageRows(store, rows, extra, key = Date.now().toString(36)) {
  const parts = Math.ceil(rows.length / PART)
  for (let i = 0; i < parts; i++) await store.batch([{ store: 'derived', key: partKey(key, i), value: rows.slice(i * PART, (i + 1) * PART) }])
  return { key, parts, total: rows.length, ...extra }
}

export const filesJob = ({ store, engine, now = Date.now }) => ({
  async step(job) {
    const p = job.params, c = { ...(job.cursor ?? { part: 0, seen: 0, added: 0, merged: 0, repeated: 0 }) }, rows = c.part < p.parts ? await store.get('derived', partKey(p.key, c.part)) : []
    if (!rows) throw new SigError('import_lost', 'The saved part of this import is gone. Choose the files again.')
    const m = mergeEvents(engine.table, rows.map(r => linkRow(r, engine.dict)))
    c.part++; c.seen += rows.length; c.added += m.report.added; c.merged += m.report.merged; c.repeated += m.report.repeated
    const finished = c.part >= p.parts, ops = [...m.table.chunks(m.months).map(([key, value]) => ({ store: 'events', key, value })), ...engine.dict.ops()]
    if (rows.length) ops.push({ store: 'derived', key: partKey(p.key, c.part - 1), del: true })
    if (finished && p.source) ops.push({ store: 'meta', key: `source:${p.source}`, value: { at: now(), names: p.names, plays: p.total, left: p.left } })
    return { cursor: c, done: c.seen, total: p.total, finished, ops, result: finished ? { added: c.added, merged: c.merged, repeated: c.repeated, left: p.left } : null, committed: () => engine.commit(m.table) }
  },
})

/** Plays logged by this app: [seconds, uri, name, artist, artist uri], written when a song passed 30 seconds. Its full length is not known. */
export const logRows = plays => plays.filter(p => /^spotify:track:\w{22}$/.test(p[1])).map(([s, uri, name, artist, au]) => ({ end: s * 1000, ms: null, id: uri.slice(14), name, artist, artistId: /^spotify:artist:(\w{22})$/.exec(au ?? '')?.[1], src: SOURCE.local }))
