import { Dictionaries } from '../src/core/dict.mjs'
import { EventTable, SOURCE } from '../src/core/events.mjs'
import { rng } from '../src/core/rng.mjs'
import { LocalClock, DAY } from '../src/core/time.mjs'
import { firstSeen } from '../src/core/aggregate.mjs'
import { genreDiscovery } from '../src/core/dna.mjs'
import { Neighbours } from '../src/core/genres.mjs'

export const T0 = Date.UTC(2020, 0, 1)
export const spotifyId = n => String(n).padStart(22, '0')

/** A made-up listener: artists 0..A-1 with S songs each. pick(day, random) says which artist plays next. */
export function listener({ artists = 40, songs = 5, days = 400, perDay = 20, seed = 3, pick, genres = 8 }) {
  const dict = new Dictionaries(), r = rng(seed), rows = []
  for (let a = 0; a < artists; a++) { dict.artists.upsert({ f: a, n: `Artist ${a}`, s: [spotifyId(a)], p: a % 100 }); const al = dict.albums.upsert({ f: a, n: `Album ${a}`, s: [spotifyId(a + 5000)] }); for (let s = 0; s < songs; s++) dict.tracks.upsert({ f: a * 100 + s, n: `Song ${a}-${s}`, s: [spotifyId(1e6 + a * 100 + s)], ar: [a], al, d: 2e5 }) }
  for (let d = 0; d < days; d++) for (let k = 0; k < perDay; k++) { const a = pick(d, r, k); rows.push({ end: T0 + d * DAY + 36e5 * 10 + k * 2e5, ms: 2e5, tr: a * songs + r.int(songs), src: SOURCE.statsfm }) }
  return context(dict, EventTable.from(rows), { genres })
}
export function context(dict, table, { genres = 8 } = {}) {
  const of = dict.artists.rows.map((_, a) => [a % genres]), size = new Uint32Array(genres).fill(Math.ceil(dict.artists.rows.length / genres)), nbr = Neighbours.from(Array.from({ length: genres }, () => [])), first = firstSeen(table, dict)
  return { dict, table, clock: new LocalClock(table.end[0] ?? T0, table.end[table.n - 1] ?? T0, () => 0), first, genres: genres ? { of, size, nbr } : null, genreFirst: genreDiscovery(of, first.artists, genres) }
}
