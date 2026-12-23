import { FLAG } from './events.mjs'

/**
 * Totals for one period. Minutes come only from plays whose length is known; plays of unknown length are counted separately
 * so they are neither lost nor treated as zero minutes.
 * credit: how a song's minutes are shared between its artists - 'split' (equally, the default), 'first' (main artist only) or 'full' (each gets everything).
 */
export function totals(table, dict, a, b, { credit = 'split', minMs = 0 } = {}) {
  const T = dict.tracks.rows, trackMs = new Float64Array(T.length), trackN = new Uint32Array(T.length)
  let ms = 0, plays = 0, unknown = 0, short = 0
  for (let i = a; i < b; i++) {
    const t = table.tr[i]
    if (table.fl[i] & FLAG.noLength) { unknown++; plays++; trackN[t]++; continue }
    if (table.ms[i] < minMs) { short++; continue }
    ms += table.ms[i]; trackMs[t] += table.ms[i]; trackN[t]++; plays++
  }
  const tracks = new Map(), albums = new Map(), artists = new Map(), artistPlays = new Map(), albumPlays = new Map()
  let noArtist = 0, noAlbum = 0
  const add = (m, k, v) => m.set(k, (m.get(k) ?? 0) + v)
  for (let t = 0; t < T.length; t++) {
    if (!trackN[t]) continue
    const min = trackMs[t] / 6e4, r = T[t], ar = r.ar
    tracks.set(t, min)
    if (r.al != null) { add(albums, r.al, min); add(albumPlays, r.al, trackN[t]) } else noAlbum += min
    if (!ar?.length) { noArtist += min; continue }
    if (credit === 'first') { add(artists, ar[0], min); add(artistPlays, ar[0], trackN[t]); continue }
    for (const x of ar) { add(artists, x, credit === 'full' ? min : min / ar.length); add(artistPlays, x, trackN[t]) }
  }
  return { minutes: ms / 6e4, plays, unknown, short, trackPlays: trackN, tracks, albums, albumPlays, artists, artistPlays, noArtist, noAlbum }
}

/** The first time each song, artist and album was ever played, from the whole history. Infinity = never. */
export function firstSeen(table, dict) {
  const make = t => new Float64Array(t.rows.length).fill(Infinity), tracks = make(dict.tracks), artists = make(dict.artists), albums = make(dict.albums), T = dict.tracks.rows
  for (let i = 0; i < table.n; i++) {
    const t = table.tr[i]
    if (tracks[t] !== Infinity) continue
    tracks[t] = table.end[i]
    for (const a of T[t].ar ?? []) if (table.end[i] < artists[a]) artists[a] = table.end[i]
    if (T[t].al != null && table.end[i] < albums[T[t].al]) albums[T[t].al] = table.end[i]
  }
  return { tracks, artists, albums }
}

export const SESSION_GAP = 30 * 6e4
/** Plays with less than 30 minutes of silence between them belong to one session. */
export function sessions(table, a, b, gap = SESSION_GAP) {
  const out = []
  let s = null
  for (let i = a; i < b; i++) {
    const known = !(table.fl[i] & FLAG.noLength), start = table.end[i] - (known ? table.ms[i] : 0)
    if (!s || start - s.end > gap) { s = { start, end: table.end[i], a: i, b: i + 1, ms: 0 }; out.push(s) }
    s.end = Math.max(s.end, table.end[i]); s.b = i + 1
    if (known) s.ms += table.ms[i]
  }
  return out
}

/** The largest n entries of a Map, as [key, value]. */
export const topOf = (m, n) => [...m].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, n)
