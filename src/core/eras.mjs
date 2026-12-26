import * as S from './stats.mjs'
import { totals, artistMinutes } from './aggregate.mjs'
import { attribute } from './genres.mjs'
import { DAY } from './time.mjs'
import { rng } from './rng.mjs'

/**
 * Finds the periods between lasting changes in what you play.
 * 1. The history is cut into equal windows (four weeks). Each becomes a list of shares: genres and artists, weighted equally.
 * 2. Shares are square-rooted, so straight-line distance between two windows is their Hellinger distance. This keeps one huge artist from drowning everything else.
 * 3. Optimal partitioning picks the breakpoints that best explain the changes, paying a fixed price per extra era.
 * 4. That price is set by shuffling the windows many times: it is just high enough that shuffled (era-less) histories almost never produce a break.
 */
export function windowsOf(ctx, { size = 28, minPlays = 60, artists = 400 } = {}) {
  const { table } = ctx
  if (!table.n) return []
  const of = artistMinutes(table, ctx.dict), G = ctx.genres?.size.length ?? 0, W = size * DAY, end = table.end[table.n - 1] + 1, count = Math.floor((end - table.end[0]) / W), out = []
  for (let i = 0; i < count; i++) {
    const from = end - (count - i) * W, to = from + W, [a, b] = table.range(from, to)
    if (b - a < minPlays) { out.push({ from, to, plays: b - a, w: null }); continue }
    const t = of(a, b), pairs = t.ids.map((x, k) => [x, t.minutes[k]]), g = ctx.genres ? attribute(pairs, ctx.genres.of, ctx.genres.size).weights : null, w = new Map()      // genres keep their number, artists come after them
    if (g) { let s = 0; for (const v of g) s += v; if (s) for (let k = 0; k < G; k++) if (g[k] > 0) w.set(k, Math.sqrt((g[k] / s) * 0.5)) }
    const least = t.minutes.length > artists ? t.minutes.slice().sort()[t.minutes.length - artists] : 0, top = pairs.filter(x => x[1] >= least).sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, artists); let s = 0; for (const [, v] of top) s += v; if (s) for (const [k, v] of top) if (v > 0) w.set(G + k, Math.sqrt((v / s) * (g ? 0.5 : 1)))
    out.push({ from, to, plays: b - a, w })
  }
  return out
}

/** cost(i, j) = summed squared distance of windows i..j-1 to their mean, from pairwise dot products. */
function costTable(vecs) {
  const n = vecs.length, dot = Array.from({ length: n }, () => new Float64Array(n)), at = new Map()
  for (const v of vecs) for (const k of v.keys()) if (!at.has(k)) at.set(k, at.size)
  // One window is spread out over all names, the others are short lists of what they hold: most windows hold few of all the names
  const lists = vecs.map(v => { const e = [...v].map(([k, x]) => [at.get(k), x]).sort((x, y) => x[0] - y[0]); return [Int32Array.from(e, x => x[0]), Float32Array.from(e, x => x[1])] }), wide = new Float32Array(at.size)
  for (let i = 0; i < n; i++) {
    const [ki, vi] = lists[i]; for (let k = 0; k < ki.length; k++) wide[ki[k]] = vi[k]
    for (let j = i; j < n; j++) { const [kj, vj] = lists[j]; let s = 0; for (let k = 0; k < kj.length; k++) s += wide[kj[k]] * vj[k]; dot[i][j] = dot[j][i] = s }
    for (let k = 0; k < ki.length; k++) wide[ki[k]] = 0
  }
  // One table for every order that is tried: a cost function is only good until the next order is asked for, except the last one
  const M = n + 1, sum = new Float64Array(M * M), diag = new Float64Array(M)
  return order => {
    for (let i = 0; i < n; i++) { const row = dot[order[i]], up = i * M, at = up + M; diag[i + 1] = diag[i] + row[order[i]]; for (let j = 0; j < n; j++) sum[at + j + 1] = sum[up + j + 1] + sum[at + j] - sum[up + j] + row[order[j]] }
    return (i, j) => diag[j] - diag[i] - (sum[j * M + j] - sum[i * M + j] - sum[j * M + i] + sum[i * M + i]) / (j - i)
  }
}

export function partition(n, cost, price, shortest) {
  const best = new Float64Array(n + 1).fill(Infinity), from = new Int32Array(n + 1)
  best[0] = -price
  for (let j = shortest; j <= n; j++) for (let i = 0; i <= j - shortest; i++) { if (best[i] === Infinity) continue; const c = best[i] + cost(i, j) + price; if (c < best[j] - 1e-12) { best[j] = c; from[j] = i } }
  const cuts = []
  for (let j = n; j > 0; j = from[j]) cuts.unshift(from[j])
  return cuts
}

/** The price per break above which this history would stay in one piece: the best saving from one break, or half the best saving from two. */
export function gain(n, cost, shortest) {
  const all = cost(0, n)
  let g = 0
  for (let i = shortest; i <= n - shortest; i++) {
    g = Math.max(g, all - cost(0, i) - cost(i, n))
    for (let j = i + shortest; j <= n - shortest; j++) g = Math.max(g, (all - cost(0, i) - cost(i, j) - cost(j, n)) / 2)
  }
  return g
}

export function detectEras(ctx, { size = 28, shortest = 3, runs = 200, strict = 0.95, seed = 11 } = {}) {
  const wins = windowsOf(ctx, { size }), use = wins.map((w, i) => [w, i]).filter(x => x[0].w), n = use.length
  if (n < shortest * 2) return { eras: [], windows: wins.length, used: n, reason: 'There isn’t enough history yet to look for eras.' }
  const make = costTable(use.map(x => x[0].w)), natural = use.map((_, i) => i), random = rng(seed)
  // Neighbouring windows are alike even without eras, so shuffle in short runs instead of one by one.
  const run = 2, blocks = Array.from({ length: Math.ceil(n / run) }, (_, i) => natural.slice(i * run, (i + 1) * run)), noise = []
  for (let r = 0; r < runs; r++) noise.push(gain(n, make(random.shuffle(blocks).flat()), shortest))
  noise.sort((x, y) => x - y)
  const price = S.quantile(noise, strict), cost = make(natural), cuts = partition(n, cost, price, shortest)
  const eras = cuts.map((c, k) => ({ from: use[c][0].from, to: k + 1 < cuts.length ? use[cuts[k + 1]][0].from : wins.at(-1).to, a: c, b: k + 1 < cuts.length ? cuts[k + 1] : n }))
  eras[0].from = ctx.table.end[0]
  for (let k = 1; k < eras.length; k++) {
    const p = eras[k - 1], e = eras[k], saved = cost(p.a, e.b) - cost(p.a, p.b) - cost(e.a, e.b)
    e.strength = saved / price                                      // 1 = exactly as strong as the strongest change expected by chance
    e.pastChance = noise.filter(x => x >= saved).length / runs      // how often shuffled histories did as well
  }
  return { eras, windows: wins.length, used: n, price, size }
}

/** What set an era apart from the rest of your history: names, not explanations. */
export function describeEra(ctx, era, prev, seen = new Map()) {      // seen: hand the same Map to every era of one search, so nothing is added up twice
  const { table, dict } = ctx, t = (from, to) => { const k = from + ':' + to; if (!seen.has(k)) seen.set(k, totals(table, dict, ...table.range(from, to))); return seen.get(k) }, mine = t(era.from, era.to), rest = t(-Infinity, Infinity), before = prev && t(prev.from, prev.to)
  const lift = (x, all, floor) => { let sx = 0, sa = 0; for (const v of x.values()) sx += v; for (const v of all.values()) sa += v; return [...x].map(([k, v]) => { const p = v / sx, q = Math.max(1e-9, ((all.get(k) ?? 0) - v) / Math.max(1, sa - sx)); return [k, p * Math.log2(p / Math.max(q, floor)), p] }).sort((a, b) => b[1] - a[1]) }
  const g = ctx.genres && (x => new Map(Array.from(attribute(x.artists, ctx.genres.of, ctx.genres.size).weights, (v, k) => [k, v]).filter(e => e[1] > 0)))
  const gm = g && g(mine)
  let sum = 0; for (const v of mine.artists.values()) sum += v
  return {
    minutes: mine.minutes, plays: mine.plays, artists: lift(mine.artists, rest.artists, 1e-4).slice(0, 6).map(([k, , p]) => [k, p]), genres: g ? lift(gm, g(rest), 1e-4).slice(0, 6).map(([k, , p]) => [k, p]) : [],
    artistsEff: S.effectiveCount([...mine.artists.values()]), genresEff: gm ? S.effectiveCount([...gm.values()]) : null, change: before ? { artists: S.jsd(before.artists, mine.artists), genres: g ? S.jsd(g(before), gm) : null } : null,
  }
}
