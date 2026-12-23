import { shortestPath, distances } from './graph.mjs'
import { shrunkShare, milestone } from './genres.mjs'
import { rng } from './rng.mjs'
import { wilson, effectiveCount, hhi, mean } from './stats.mjs'

/**
 * Everything the Every Noise page needs, one row per genre. ctx as in dna.mjs; totals = totals() for the chosen period.
 * known: artists on the genre's list you have played at least `least` times in the period.
 */
export function genreTable(ctx, totals, { least = 2 } = {}) {
  const { genres, dict } = ctx, N = genres.size.length, rows = Array.from({ length: N }, () => ({ known: 0, min: 0, plays: 0, w: [] }))
  genres.of.forEach((l, a) => {
    if (!l) return
    const min = totals.artists.get(a) ?? 0, plays = totals.artistPlays.get(a) ?? 0
    if (!plays) return
    for (const g of l) { const r = rows[g]; if (plays >= least) r.known++; r.min += min; r.plays += plays; if (min > 0) r.w.push(min) }
  })
  const started = rows.filter((r, g) => r.known && genres.size[g]), typical = started.length ? started.reduce((s, r) => s + r.known, 0) / rows.reduce((s, r, g) => s + (r.known ? genres.size[g] : 0), 0) : 0
  return { typical, rows: rows.map((r, g) => { const n = genres.size[g], m = genres.meta[g]; return { g, size: n, known: r.known, share: n ? r.known / n : null, range: n ? wilson(Math.min(r.known, n), n) : null, fair: n ? shrunkShare(r.known, n, typical) : null, min: r.min, plays: r.plays, artistsEff: effectiveCount(r.w), hhi: hhi(r.w), rank: m[9] ?? null, obscurity: m[9] ? (m[9] - 1) / (N - 1) : null, found: ctx.genreFirst?.[g] === Infinity ? null : ctx.genreFirst?.[g] ?? null, level: milestone(r.known, n) } }) }
}

/** How many genres had been discovered by the end of each month. */
export function progression(genreFirst, months) { const t = Array.from(genreFirst).filter(x => x !== Infinity).sort((a, b) => a - b); let i = 0; return months.map(([key, , to]) => { while (i < t.length && t[i] < to) i++; return [key, i] }) }

/** Cost of stepping between two genres: small when they share many artists. -ln(likeness), so a chain's cost is that of the product of its links. */
const step = s => -Math.log(Math.max(1e-4, s))
export const genreNeighbours = nbr => {
  // The stored lists are cut at 40, so a link may exist in one direction only. Count the missing ways back, then fill flat arrays with both.
  const N = nbr.length, has = (a, b) => { for (let k = nbr.at[a]; k < nbr.at[a + 1]; k++) if (nbr.to[k] === b) return true; return false }, at = new Uint32Array(N + 1), back = []
  for (let g = 0; g < N; g++) { at[g + 1] += nbr.at[g + 1] - nbr.at[g]; for (let k = nbr.at[g]; k < nbr.at[g + 1]; k++) if (!has(nbr.to[k], g)) { back.push(k, g); at[nbr.to[k] + 1]++ } }
  for (let g = 0; g < N; g++) at[g + 1] += at[g]
  const fill = at.slice(0, N), to = new Uint16Array(at[N]), cost = new Float32Array(at[N]), put = (g, h, s) => { to[fill[g]] = h; cost[fill[g]++] = step(s) }
  for (let g = 0; g < N; g++) for (let k = nbr.at[g]; k < nbr.at[g + 1]; k++) put(g, nbr.to[k], nbr.like[k])
  for (let i = 0; i < back.length; i += 2) put(nbr.to[back[i]], back[i + 1], nbr.like[back[i]])
  return g => { const out = []; for (let k = at[g]; k < at[g + 1]; k++) out.push([to[k], cost[k]]); return out }
}

/** Route between two sets of genres (an artist or song brings all of its genres). Extra steps cost a little, so routes stay short when they can. */
export function genrePath(near, from, to, { avoid, perStep = 0.6 } = {}) {
  const ends = l => new Map(l.map(g => [g, 0]))
  return shortestPath(g => near(g).map(([h, c]) => [h, c + perStep]), ends(from), ends(to), { avoid: new Set(avoid) })
}

/**
 * Drifts away from a starting point: every step picks a genre further from the start than the last one, close enough to the last to follow.
 * Artists (by the sample song's artist) are not repeated.
 */
export function blackHole(near, start, { steps = 25, seed = 1, accept = () => true } = {}) {
  const dist = distances(near, start), max = Math.max(...dist.values()), random = rng(seed), out = [{ g: start, far: 0 }], seen = new Set([start])
  let at = start
  while (out.length < steps) {
    const here = dist.get(at), goal = (max * out.length) / (steps - 1), options = near(at).filter(([h]) => !seen.has(h) && (dist.get(h) ?? 0) > here && accept(h))
    let next
    if (options.length) next = options[Math.max(0, random.weighted(options.map(([h, c]) => Math.exp(-Math.abs(dist.get(h) - goal)) * Math.exp(-c / 2))))][0]
    else { const far = [...dist].filter(([h, d]) => !seen.has(h) && d > here && accept(h)).sort((a, b) => a[1] - b[1]).slice(0, 8); if (!far.length) break; next = far[random.int(far.length)][0] }
    seen.add(next); out.push({ g: next, far: dist.get(next) / max, jump: !options.length }); at = next
  }
  return out
}

/**
 * Blind spots: genres you know far less of than their closest neighbours suggest. expected = likeness-weighted average of the neighbours' corrected shares.
 */
export function blindSpots(ctx, table, { minSize = 40, limit = 40, neighbours = 12 } = {}) {
  const { nbr } = ctx.genres, out = []
  for (const r of table.rows) {
    if (r.size < minSize) continue
    const near = nbr.get(r.g).slice(0, neighbours).filter(([h]) => table.rows[h].size >= minSize)
    if (near.length < 4) continue
    const w = near.reduce((s, x) => s + x[1], 0), expected = near.reduce((s, [h, v]) => s + v * table.rows[h].fair, 0) / w, gap = expected - r.fair
    if (gap > 0.02 && r.range[1] < expected) out.push({ g: r.g, expected, share: r.share, gap, near: near.slice(0, 3).map(x => x[0]) })
  }
  return out.sort((a, b) => b.gap - a.gap).slice(0, limit)
}

/** Unexplored genres next to ones you love, weighted by your minutes and how alike they are. Each comes with the genres that led to it. */
export function relatedGenres(ctx, table, { maxShare = 0.03, minSize = 20, limit = 40 } = {}) {
  const score = new Map()
  for (const r of table.rows) { if (!(r.min > 0)) continue; const pull = Math.log1p(r.min); for (const [h, s] of ctx.genres.nbr.get(r.g)) { const x = table.rows[h]; if (x.size < minSize || (x.share ?? 1) > maxShare) continue; const e = score.get(h) ?? { g: h, score: 0, via: [] }; e.score += pull * s; e.via.push([r.g, pull * s]); score.set(h, e) } }
  return [...score.values()].sort((a, b) => b.score - a.score).slice(0, limit).map(e => ({ ...e, via: e.via.sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]) }))
}

/** Digging: the oldest genres in your history, and ones you once played a lot and then left. */
export function archaeology(ctx, table, recent, { limit = 30 } = {}) {
  const met = table.rows.filter(r => r.found !== null).sort((a, b) => a.found - b.found).slice(0, limit).map(r => ({ g: r.g, found: r.found, min: r.min }))
  const left = table.rows.filter(r => r.min >= 120 && (recent.rows[r.g].min ?? 0) < r.min * 0.005).sort((a, b) => b.min - a.min).slice(0, limit).map(r => ({ g: r.g, min: r.min, found: r.found }))
  return { met, left }
}

/** A random unexplored genre. novelty 0 stays near what you play, 1 goes anywhere; obscure 0-1 favors genres few people play. */
export function roulette(ctx, table, { novelty = 0.5, obscure = 0.3, minSize = 10, seed = Date.now(), count = 1 } = {}) {
  const random = rng(seed), near = new Float64Array(table.rows.length)
  for (const r of table.rows) if (r.min > 0) for (const [h, s] of ctx.genres.nbr.get(r.g)) near[h] = Math.max(near[h], s * Math.min(1, Math.log1p(r.min) / 8))
  const pool = table.rows.filter(r => r.size >= minSize && r.known <= 2), w = pool.map(r => ((1 - novelty) * near[r.g] * 4 + novelty * 0.25) * (1 - obscure + 2 * obscure * (r.obscurity ?? 0.5))), out = []
  while (out.length < count && out.length < pool.length) { const i = random.weighted(w); if (i < 0) break; w[i] = 0; out.push({ g: pool[i].g, near: near[pool[i].g] }) }
  return out
}

/** Your artists by how widely known they are, top (famous) to bottom (barely known). Popularity is today's Spotify score. */
export const DEPTHS = [['Above the surface', 70], ['At the waterline', 55], ['Just below', 40], ['Deep', 25], ['Very deep', 10], ['The bottom', 0]]
export function iceberg(ctx, totals, { perLevel = 24, least = 5 } = {}) {
  const levels = DEPTHS.map(([name, from]) => ({ name, from, artists: [], count: 0, min: 0 }))
  let unknown = 0
  for (const [a, min] of totals.artists) { const p = ctx.dict.artists.rows[a].p, plays = totals.artistPlays.get(a); if (plays < least) continue; if (p == null) { unknown++; continue } const l = levels.find(x => p >= x.from); l.count++; l.min += min; l.artists.push([a, min, p]) }
  for (const l of levels) l.artists = l.artists.sort((x, y) => y[1] - x[1]).slice(0, perLevel)
  return { levels, unknown }
}
export const averageShare = table => mean(table.rows.filter(r => r.known).map(r => r.share))
