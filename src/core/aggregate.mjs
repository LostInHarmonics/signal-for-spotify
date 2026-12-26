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
  // Added up in plain arrays and turned into Maps once at the end: several times quicker than changing a Map for every song
  const tracks = new Map(), al = tally(dict.albums.rows.length), ar1 = tally(dict.artists.rows.length)
  let noArtist = 0, noAlbum = 0
  for (let t = 0; t < T.length; t++) {
    const k = trackN[t]; if (!k) continue
    const min = trackMs[t] / 6e4, r = T[t], ar = r.ar
    tracks.set(t, min)
    if (r.al != null) al.add(r.al, min, k); else noAlbum += min
    if (!ar?.length) { noArtist += min; continue }
    if (credit === 'first') { ar1.add(ar[0], min, k); continue }
    const share = credit === 'full' ? min : min / ar.length
    for (let j = 0; j < ar.length; j++) ar1.add(ar[j], share, k)
  }
  const [albums, albumPlays] = al.maps(), [artists, artistPlays] = ar1.maps()
  return { minutes: ms / 6e4, plays, unknown, short, trackPlays: trackN, tracks, albums, albumPlays, artists, artistPlays, noArtist, noAlbum }
}

/**
 * Minutes per artist for many short stretches of a long history. Looks only at the plays inside each stretch, where totals() walks through every song you know.
 * Returns a function (a, b) -> { ids, minutes, plays }, three lists of the same length, and all: the minutes of every play. Plays of unknown length count as plays, with no minutes.
 */
export function artistMinutes(table, dict, credit = 'split') {
  const T = dict.tracks.rows, sum = new Float64Array(dict.artists.rows.length), count = new Uint32Array(sum.length)
  return (a, b) => {
    const ids = []; let all = 0
    for (let i = a; i < b; i++) {
      const ms = table.fl[i] & FLAG.noLength ? 0 : table.ms[i], ar = T[table.tr[i]].ar; all += ms; if (!ar?.length) continue
      const n = credit === 'first' ? 1 : ar.length, part = credit === 'split' ? ms / n : ms
      for (let j = 0; j < n; j++) { const x = ar[j]; if (!count[x]) ids.push(x); count[x]++; sum[x] += part }
    }
    const minutes = Float64Array.from(ids, x => sum[x] / 6e4), plays = Uint32Array.from(ids, x => count[x]); for (const x of ids) sum[x] = count[x] = 0
    return { ids, minutes, plays, all: all / 6e4 }
  }
}

/** Sums for numbered things, kept in the order they first appear. */
function tally(size) {
  const sum = new Float64Array(size), plays = new Uint32Array(size), order = []
  return { add(i, v, n) { if (!plays[i]) order.push(i); sum[i] += v; plays[i] += n }, maps() { const a = new Map(), b = new Map(); for (const i of order) { a.set(i, sum[i]); b.set(i, plays[i]) } return [a, b] } }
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
export function topOf(m, n) {
  const before = (x, y) => y[1] - x[1] || x[0] - y[0]
  if (m.size <= n * 8) return [...m].sort(before).slice(0, n)
  const best = []      // a short sorted list is enough; sorting 100,000 songs to show 50 is not
  for (const e of m) {
    if (best.length === n && before(e, best[n - 1]) > 0) continue
    let lo = 0, hi = best.length; while (lo < hi) { const mid = (lo + hi) >> 1; before(e, best[mid]) < 0 ? hi = mid : lo = mid + 1 }
    best.splice(lo, 0, e); if (best.length > n) best.pop()
  }
  return best
}
