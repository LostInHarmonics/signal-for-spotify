import * as S from './stats.mjs'
import { rng } from './rng.mjs'
import { attribute } from './genres.mjs'
import { DAY } from './time.mjs'

/** Per-song facts from the whole history: plays, minutes, first and last time. */
export function songFacts(table, n) {
  const plays = new Uint32Array(n), min = new Float64Array(n), last = new Float64Array(n), first = new Float64Array(n), spread = new Uint16Array(n), month = new Int32Array(n).fill(-1)
  for (let i = 0; i < table.n; i++) { const t = table.tr[i]; if (!plays[t]) first[t] = table.end[i]; plays[t]++; min[t] += table.ms[i] / 6e4; last[t] = table.end[i]; const m = Math.floor(table.end[i] / (30 * DAY)); if (m !== month[t]) { month[t] = m; spread[t]++ } }     // plays are in time order, so counting changes counts months
  return { plays, min, last, first, spread }
}

/** Songs you played a lot and then dropped. Ranked by plays, held back if the last play was recent. */
export function forgotten(facts, { now, quietDays = 365, least = 12, limit = 100 } = {}) {
  const out = []
  for (let t = 0; t < facts.plays.length; t++) { const days = (now - facts.last[t]) / DAY; if (facts.plays[t] >= least && days >= quietDays) out.push({ t, plays: facts.plays[t], days: Math.round(days), score: Math.log(facts.plays[t]) * Math.min(1.6, days / 365) ** 0.5 }) }
  return out.sort((a, b) => b.score - a.score).slice(0, limit)
}

/** Songs you barely know by artists you play all the time. */
export function deepCuts(ctx, facts, artistPlays, { artists = 60, maxPlays = 2, perArtist = 3, seed = 1, limit = 100 } = {}) {
  const top = new Map([...artistPlays].sort((a, b) => b[1] - a[1]).slice(0, artists)), found = new Map(), r = rng(seed)
  ctx.dict.tracks.rows.forEach((t, i) => { const a = t.ar?.[0]; if (top.has(a) && t.s?.length && facts.plays[i] <= maxPlays) { if (!found.has(a)) found.set(a, []); found.get(a).push(i) } })
  return r.shuffle([...found].flatMap(([a, l]) => r.shuffle(l).slice(0, perArtist).map(t => ({ t, a, plays: facts.plays[t], artistPlays: top.get(a) })))).slice(0, limit)
}

/** Songs you came back to in many different months: the steady center of your taste. */
export function comfort(facts, { now, limit = 100, seed = 1, minMonths = 4 } = {}) {
  const pool = []
  for (let t = 0; t < facts.plays.length; t++) if (facts.spread[t] >= minMonths && now - facts.last[t] < 540 * DAY) pool.push({ t, months: facts.spread[t], plays: facts.plays[t] })
  const r = rng(seed), w = pool.map(p => p.months ** 1.5), out = []
  while (out.length < limit && out.length < pool.length) { const i = r.weighted(w); out.push(pool[i]); w[i] = 0 }
  return out
}

/** Genre shares for one artist, equal split. */
export const genresOf = (ctx, a) => { const l = ctx.genres?.of[a]; return l?.length ? l.map(g => [g, 1 / l.length]) : [] }
/** How alike two genre mixes are, 0-1, counting related genres as partly shared. */
export function likeness(genres) {
  const map = new Map(), near = g => { if (!map.has(g)) map.set(g, new Map([[g, 1], ...genres.nbr.get(g).map(([h, s]) => [h, s])])); return map.get(g) }
  const cross = (x, y) => { let s = 0; for (const [g, p] of x) { const n = near(g); for (const [h, q] of y) s += p * q * (n.get(h) ?? 0) } return s }
  return (x, y) => { const a = cross(x, x), b = cross(y, y); return a && b ? Math.min(1, cross(x, y) / Math.sqrt(a * b)) : 0 }
}

/**
 * Two people's listening compared. Each side: { artists: Map(name -> minutes), genres: Map(name -> minutes), popularity: Map(name -> 0-100) }.
 * Uses names because the other list may come from a file. Nothing is looked up about the other person.
 */
export function compatibility(a, b) {
  const both = [...a.artists.keys()].filter(k => b.artists.has(k)), sum = m => [...m.values()].reduce((s, x) => s + x, 0), sa = sum(a.artists), sb = sum(b.artists)
  if (!sa || !sb) return null
  const shared = both.map(k => ({ name: k, a: a.artists.get(k) / sa, b: b.artists.get(k) / sb, pop: a.popularity?.get(k) ?? b.popularity?.get(k) ?? null })).sort((x, y) => Math.min(y.a, y.b) - Math.min(x.a, x.b))
  const part = (x, y) => ({ jaccard: S.jaccard(x.keys(), y.keys()), cosine: S.cosine(x, y), jsd: S.jsd(x, y) }), artists = part(a.artists, b.artists), genres = a.genres.size && b.genres.size ? part(a.genres, b.genres) : null
  const only = (x, y, total) => [...x].filter(([k]) => !y.has(k)).sort((p, q) => q[1] - p[1]).slice(0, 15).map(([name, m]) => ({ name, share: m / total }))
  const overlap = both.reduce((s, k) => s + Math.min(a.artists.get(k) / sa, b.artists.get(k) / sb), 0)
  return { artists, genres, overlap, shared: shared.slice(0, 30), sharedCount: both.length, obscure: shared.filter(x => x.pop !== null && x.pop < 35).slice(0, 15), onlyA: only(a.artists, b.artists, sa), onlyB: only(b.artists, a.artists, sb), score: genres ? (1 - genres.jsd) * 0.5 + (1 - artists.jsd) * 0.5 : 1 - artists.jsd }
}

/** Unexplored genres in growing distance from home, for easing out of the comfort zone. */
export function outward(ctx, table, { steps = 20, maxKnown = 0.05, seed = 1 } = {}) {
  const home = new Float64Array(table.rows.length), sum = table.rows.reduce((s, r) => s + r.min, 0), r = rng(seed)
  if (!sum) return []
  for (const x of table.rows) { home[x.g] += x.min / sum; for (const [h, s] of ctx.genres.nbr.get(x.g)) home[h] += (s * x.min) / sum }
  const pool = table.rows.filter(x => x.size >= 15 && (x.share ?? 1) <= maxKnown).map(x => ({ g: x.g, near: home[x.g] })).sort((a, b) => b.near - a.near)
  if (!pool.length) return []
  return Array.from({ length: Math.min(steps, pool.length) }, (_, i) => { const at = Math.floor((i / steps) ** 1.6 * (pool.length - 12)), w = Math.max(6, Math.floor(pool.length / 60)); return pool[Math.max(0, Math.min(pool.length - 1, at + r.int(w)))] }).filter((x, i, l) => l.findIndex(y => y.g === x.g) === i)
}
export const genreWeights = (ctx, artists) => attribute(artists, ctx.genres.of, ctx.genres.size)
