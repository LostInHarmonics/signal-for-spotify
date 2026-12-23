import { Dictionaries } from './dict.mjs'
import { EventTable, SOURCE } from './events.mjs'
import { rng } from './rng.mjs'
import { Neighbours } from './genres.mjs'

/** A made-up listener of any size, for speed measurements. Popularity is long-tailed, like real listening. */
export function bigListener({ plays = 1e6, songs = 1e5, artists = 4e4, genres = 1e4, from = Date.UTC(2010, 0, 1), to = Date.UTC(2026, 0, 1), seed = 1 }) {
  const r = rng(seed), dict = new Dictionaries(), id = (k, i) => k + String(i).padStart(21, '0')
  for (let a = 0; a < artists; a++) dict.artists.upsert({ f: a, n: `Artist ${a}`, s: [id('a', a)], p: r.int(101) })
  for (let a = 0; a < artists; a++) dict.albums.upsert({ f: a, n: `Album ${a}`, s: [id('b', a)] })
  for (let t = 0; t < songs; t++) { const a = Math.floor(r() ** 1.6 * artists); dict.tracks.upsert({ f: t, n: `Song ${t}`, s: [id('t', t)], ar: r() < 0.2 ? [a, r.int(artists)] : [a], al: a, d: 18e4 + r.int(12e4) }) }
  const table = new EventTable(plays), step = (to - from) / plays
  for (let i = 0; i < plays; i++) { table.end[i] = from + i * step + r() * step * 0.9; table.ms[i] = 6e4 + r.int(2e5); table.tr[i] = Math.floor(r() ** 2.2 * songs); table.src[i] = SOURCE.statsfm }
  const of = Array.from({ length: artists }, () => r() < 0.35 ? null : Array.from(new Set(Array.from({ length: 1 + r.int(8) }, () => r.int(genres)))).sort((x, y) => x - y)), size = new Uint32Array(genres), nbr = Neighbours.from(Array.from({ length: genres }, () => Array.from({ length: 40 }, () => [r.int(genres), r() * 0.6, 1 + r.int(50)])))
  for (const l of of) if (l) for (const g of l) size[g]++
  return { dict, table, genres: { of, size, nbr } }
}
