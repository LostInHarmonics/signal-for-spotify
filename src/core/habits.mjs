import * as S from './stats.mjs'
import { rng } from './rng.mjs'
import { totals } from './aggregate.mjs'
import { FLAG } from './events.mjs'
import { DAY } from './time.mjs'

/**
 * Patterns in how you listen. Everything counts what happened; nothing here says why.
 */

/** Songs you usually leave early. A play counts as left when it lasted less than half of the song. Sorted by the share that is almost certainly real, so 2 of 2 doesn't beat 40 of 50. */
export function skips(table, songs, { from = 0, to = table.n, least = 6, half = 0.5 } = {}) {
  const n = new Uint32Array(songs.length), left = new Uint32Array(songs.length), at = new Float64Array(songs.length); let known = 0, unknown = 0, all = 0
  for (let i = from; i < to; i++) { const t = table.tr[i], d = songs[t].d; if (!(d > 30000) || table.fl[i] & FLAG.noLength) { unknown++; continue } known++; n[t]++; if (table.ms[i] < d * half) { left[t]++; all++; at[t] += table.ms[i] / d } }
  const out = []; for (let t = 0; t < n.length; t++) if (n[t] >= least && left[t] >= 2) { const [low] = S.wilson(left[t], n[t]); out.push({ t, plays: n[t], left: left[t], share: left[t] / n[t], sure: low, stop: at[t] / left[t] }) }
  return { usual: known ? all / known : null, known, unknown, songs: out.sort((a, b) => b.sure - a.sure || b.left - a.left) }
}

/**
 * How long songs take to stick: days from the first play until a song was played `times` times within `days` days.
 * Songs first heard in the first `lead` days of the history are left out, because their real first play may be missing.
 */
export function attachment(table, songs, { times = 5, days = 14, lead = 60, least = 10 } = {}) {
  const first = new Float64Array(songs).fill(NaN), stuck = new Float64Array(songs).fill(NaN), plays = new Uint32Array(songs), last = new Map(); if (!table.n) return null; const t0 = table.end[0], now = table.end[table.n - 1]
  for (let i = 0; i < table.n; i++) { const t = table.tr[i], e = table.end[i]; plays[t]++; if (Number.isNaN(first[t])) first[t] = e; if (!Number.isNaN(stuck[t])) continue; let q = last.get(t); if (!q) last.set(t, q = []); q.push(e); if (q.length > times) q.shift(); if (q.length === times && e - q[0] <= days * DAY) { stuck[t] = e; last.delete(t) } }
  const list = [], years = new Map(); let never = 0
  for (let t = 0; t < songs; t++) { if (plays[t] < least || first[t] - t0 < lead * DAY || now - first[t] < days * DAY) continue; if (Number.isNaN(stuck[t])) { never++; continue } const d = (stuck[t] - first[t]) / DAY; list.push({ t, days: d, plays: plays[t], first: first[t], at: stuck[t] }); const y = new Date(first[t]).getUTCFullYear(); if (!years.has(y)) years.set(y, []); years.get(y).push(d) }
  const d = list.map(x => x.days).sort((a, b) => a - b), edges = [1, 3, 7, 14, 30, 90, 365, Infinity], bars = edges.map((e, i) => ({ upTo: e, n: d.filter(x => x < e && x >= (edges[i - 1] ?? -1)).length }))
  return { songs: list.length, never, median: d.length ? S.quantile(d, 0.5) : null, quarter: d.length ? S.quantile(d, 0.25) : null, late: d.length ? S.quantile(d, 0.75) : null, bars, instant: list.filter(x => x.days < 1).sort((a, b) => b.plays - a.plays).slice(0, 30), slow: list.filter(x => x.days >= 90).sort((a, b) => b.days - a.days).slice(0, 30), years: [...years].sort((a, b) => a[0] - b[0]).filter(x => x[1].length >= 10).map(([y, l]) => ({ year: y, n: l.length, median: S.quantile(l.sort((a, b) => a - b), 0.5) })) }
}

const PARTS = { hours: { names: ['Night', 'Morning', 'Afternoon', 'Evening'], of: (d, h) => Math.floor(h / 6) }, week: { names: ['Weekdays', 'Weekend'], of: d => { const w = ((d + 4) % 7 + 7) % 7; return w === 0 || w === 6 ? 1 : 0 } }, seasons: { names: ['Winter', 'Spring', 'Summer', 'Autumn'], of: d => Math.floor((new Date(d * DAY).getUTCMonth() + 1) % 12 / 3) } }
/** Splits by time of day, weekday or season (northern half of the world; `south` swaps them). */
export const splitNames = (by, south) => by === 'seasons' && south ? ['Summer', 'Autumn', 'Winter', 'Spring'] : PARTS[by].names
/**
 * What belongs to a time: artists (or genres, or songs) heard on more of its days than their overall habit predicts.
 * Counts days, not plays, so one long binge counts once. The score is a log-odds ratio with an informative prior, divided by its own uncertainty (Monroe et al. 2008).
 */
export function distinctive(table, songs, clock, { by = 'hours', from = 0, to = table.n, keysOf = r => r.ar ?? [], prior = 200, least = 5, top = 12 } = {}) {
  const P = PARTS[by], k = P.names.length, count = Array.from({ length: k }, () => new Map()), sum = Array(k).fill(0), all = new Map(), min = Array(k).fill(0), plays = Array(k).fill(0), seen = new Set(); let total = 0, day = null
  for (let i = from; i < to; i++) { const d = clock.day(table.end[i]), g = P.of(d, clock.hour(table.end[i])); if (d !== day) { seen.clear(); day = d } min[g] += table.ms[i] / 6e4; plays[g]++; for (const a of keysOf(songs[table.tr[i]], table.tr[i])) { const id = a * k + g; if (seen.has(id)) continue; seen.add(id); count[g].set(a, (count[g].get(a) ?? 0) + 1); sum[g]++; all.set(a, (all.get(a) ?? 0) + 1); total++ } }
  return count.map((m, g) => {
    const l = [], rest = total - sum[g]; if (sum[g] > 20 && rest > 20) for (const [a, y] of m) { if (y < least) continue; const pr = prior * all.get(a) / total, z = all.get(a) - y, odds = (y1, n1) => Math.log((y1 + pr) / (n1 + prior - y1 - pr)), d = odds(y, sum[g]) - odds(z, rest), sd = Math.sqrt(1 / (y + pr) + 1 / (z + pr)); const times = (y / sum[g]) / ((z || 0.5) / rest); if (d / sd > 2.6 && times >= 1.25) l.push({ key: a, z: d / sd, days: y, of: all.get(a), times }) }        // strict, because hundreds of artists are looked at
    return { part: g, minutes: min[g], plays: plays[g], list: l.sort((a, b) => b.z - a.z).slice(0, top) }
  })
}

/** How far taste in each window is from an anchor window: Jensen-Shannon divergence of artist minutes, 0 (the same) to 1 (nothing in common). */
export function drift(table, dict, anchor, windows, { least = 300, weigh = t => t.artists } = {}) {
  const of = ([a, b]) => { const [x, y] = table.range(a, b); if (x === y) return null; const t = totals(table, dict, x, y); return t.minutes >= least ? weigh(t) : null }, base = of(anchor); if (!base) return null
  return windows.map(w => { const m = of(w); return m ? S.jsd(base, m) : null })
}

/** Artists credited on the same songs you played. Edges: [a, b, songs, minutes]. */
export function collaborations(songs, tracks, { least = 1 } = {}) {
  const e = new Map(); for (const [t, min] of tracks) { const ar = [...new Set(songs[t].ar ?? [])]; if (ar.length < 2 || ar.length > 8) continue; for (let i = 0; i < ar.length; i++) for (let j = i + 1; j < ar.length; j++) { const a = Math.min(ar[i], ar[j]), b = Math.max(ar[i], ar[j]), k = a * 1e7 + b, o = e.get(k); o ? (o[2]++, o[3] += min) : e.set(k, [a, b, 1, min]) } }
  return [...e.values()].filter(x => x[2] >= least).sort((a, b) => b[3] - a[3])
}

/**
 * Is an album's order better than chance? `cost(a, b)` says how rough a step between two songs is. Compares the real order with random ones.
 * share: the part of random orders that are rougher. 0.95 means only one in twenty flows better.
 */
export function sequencing(n, cost, { runs = 2000, seed = 3, circular = false } = {}) {
  if (n < 4) return null; const sum = o => { let s = 0, k = 0; for (let i = 1; i < o.length; i++) { const c = cost(o[i - 1], o[i]); if (c !== null && c !== undefined) { s += c; k++ } } return k ? s / k : null }, mine = sum(Array.from({ length: n }, (_, i) => i)); if (mine === null) return null
  const r = rng(seed); let worse = 0, equal = 0, total = 0; for (let q = 0; q < runs; q++) { const o = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = r.int(i + 1); [o[i], o[j]] = [o[j], o[i]] } const c = sum(o); total += c; if (c > mine + 1e-9) worse++; else if (Math.abs(c - mine) <= 1e-9) equal++ }
  return { cost: mine, usual: total / runs, share: (worse + equal / 2) / runs }
}

// ---------- which dropped songs come back
/** Everything known about each dropped song at a moment, using only what happened before it. */
export function dropped(table, songs, at, { quiet = 180, least = 6, artistDays = 90 } = {}) {
  const end = table.find(at), n = songs.length, plays = new Uint32Array(n), first = new Float64Array(n), last = new Float64Array(n), back = new Uint16Array(n), months = new Uint16Array(n), mo = new Int32Array(n).fill(-1), left = new Uint32Array(n), recent = new Map(), since = at - artistDays * DAY
  for (let i = 0; i < end; i++) { const t = table.tr[i], e = table.end[i]; if (!plays[t]) first[t] = e; else if (e - last[t] > quiet * DAY) back[t]++; plays[t]++; last[t] = e; const m = Math.floor(e / (30 * DAY)); if (m !== mo[t]) { mo[t] = m; months[t]++ } if (songs[t].d && !(table.fl[i] & FLAG.noLength) && table.ms[i] < songs[t].d / 2) left[t]++; if (e >= since) for (const a of songs[t].ar ?? []) recent.set(a, (recent.get(a) ?? 0) + 1) }
  const out = []; for (let t = 0; t < n; t++) { if (plays[t] < least || at - last[t] < quiet * DAY) continue; let near = 0; for (const a of songs[t].ar ?? []) near = Math.max(near, recent.get(a) ?? 0); out.push({ t, x: [Math.log(plays[t]), Math.log((at - last[t]) / DAY), Math.log1p(back[t]), Math.log(months[t]), Math.log1p(near), Math.log1p((last[t] - first[t]) / DAY), left[t] / plays[t]] }) }
  return out
}
export const COMEBACK = ['Times played', 'Time since the last play', 'Came back before', 'Months it was played in', 'Its artist, lately', 'How long it was around', 'Share left early']
/** Logistic regression with a small penalty, on standardised features. */
export function fitLogit(X, y, { rounds = 300, rate = 0.5, penalty = 0.002 } = {}) {
  const w = X[0].length, n = X.length, mean = Array(w).fill(0), sd = Array(w).fill(0); for (const r of X) r.forEach((v, i) => { mean[i] += v / n }); for (const r of X) r.forEach((v, i) => { sd[i] += (v - mean[i]) ** 2 / n }); for (let i = 0; i < w; i++) sd[i] = Math.sqrt(sd[i]) || 1
  const b = Array(w).fill(0), Z = X.map(r => r.map((v, i) => (v - mean[i]) / sd[i])), p0 = Math.min(0.999, Math.max(0.001, y.reduce((s, v) => s + v, 0) / n)); let c = Math.log(p0 / (1 - p0))
  for (let k = 0; k < rounds; k++) { const g = Array(w).fill(0); let gc = 0; for (let q = 0; q < n; q++) { let s = c; for (let i = 0; i < w; i++) s += b[i] * Z[q][i]; const e = 1 / (1 + Math.exp(-s)) - y[q]; gc += e; for (let i = 0; i < w; i++) g[i] += e * Z[q][i] } c -= rate * gc / n; for (let i = 0; i < w; i++) b[i] -= rate * (g[i] / n + penalty * b[i]) }
  return { weights: b, predict: r => { let s = c; for (let i = 0; i < w; i++) s += b[i] * (r[i] - mean[i]) / sd[i]; return 1 / (1 + Math.exp(-s)) } }
}
/** Chance that a random song that came back was ranked above a random one that didn't. 0.5 is guessing. */
export function auc(scores, y) { const l = scores.map((s, i) => [s, y[i]]).sort((a, b) => a[0] - b[0]); let rank = 0, pos = 0, i = 0; while (i < l.length) { let j = i; while (j < l.length && l[j][0] === l[i][0]) j++; for (let k = i; k < j; k++) if (l[k][1]) { rank += (i + j + 1) / 2; pos++ } i = j } const neg = l.length - pos; return pos && neg ? (rank - pos * (pos + 1) / 2) / (pos * neg) : null }
/**
 * Learns from your own past which dropped songs you returned to within `ahead` days, checks itself on the latest year it never saw, then looks at today's.
 */
export function comebacks(table, songs, now, { ahead = 365, times = 2, steps = 4, limit = 60, ...o } = {}) {
  if (!table.n) return null; const label = (list, at) => { const [a, b] = table.range(at, at + ahead * DAY), n = new Uint16Array(songs.length); for (let i = a; i < b; i++) n[table.tr[i]]++; return list.map(x => n[x.t] >= times ? 1 : 0) }
  const sets = []; for (let k = 1; k <= steps + 1; k++) { const at = now - k * ahead * DAY; if (at - table.end[0] < 365 * DAY) break; const l = dropped(table, songs, at, o); if (l.length >= 40) sets.push({ x: l.map(q => q.x), y: label(l, at) }) }
  if (sets.length < 2) return null; const [test, ...train] = sets, X = train.flatMap(s => s.x), y = train.flatMap(s => s.y), hits = y.reduce((s, v) => s + v, 0); if (hits < 15) return null
  const m = fitLogit(X, y), p = test.x.map(m.predict), base = test.y.reduce((s, v) => s + v, 0) / test.y.length, order = p.map((v, i) => [v, test.y[i]]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(10, Math.round(p.length / 10)))
  const final = fitLogit([...X, ...test.x], [...y, ...test.y]), today = dropped(table, songs, now, o).map(q => ({ t: q.t, chance: final.predict(q.x) })).sort((a, b) => b.chance - a.chance)
  return { songs: today.slice(0, limit), of: today.length, check: { auc: auc(p, test.y), base, best: order.reduce((s, v) => s + v[1], 0) / order.length, songs: p.length, trained: y.length }, weights: COMEBACK.map((name, i) => ({ name, weight: final.weights[i] })).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)) }
}

// ---------- where in a song you listen again
export const BINS = 100
/** Adds one stretch that was heard, from and to in milliseconds. */
export function addPass(rec, from, to, long) { if (!(long > 10000) || !(to - from >= 800)) return rec; const r = rec ?? { n: Array(BINS).fill(0), plays: 0, d: long }, a = from / long * BINS, b = Math.min(BINS, to / long * BINS); for (let i = Math.max(0, Math.floor(a)); i < Math.min(BINS, Math.ceil(b)); i++) { const part = Math.min(i + 1, b) - Math.max(i, a); if (part > 0.5) r.n[i]++ } return r }
/** The stretches heard clearly more often than the song as a whole: [{ from, to, times }], 0-1 along the song. */
export function replayed(rec, { least = 3 } = {}) { if (!rec) return []; const s = [...rec.n].sort((a, b) => a - b), mid = s[BINS >> 1], out = []; for (let i = 0; i < BINS; i++) { if (rec.n[i] < mid + least || rec.n[i] < mid * 1.5) continue; const l = out.at(-1); if (l && i - l.end <= 1) { l.end = i + 1; l.times = Math.max(l.times, rec.n[i]) } else out.push({ start: i, end: i + 1, times: rec.n[i] }) } return out.filter(x => x.end - x.start >= 2).map(x => ({ from: x.start / BINS, to: x.end / BINS, times: x.times, usual: mid })).sort((a, b) => b.times - a.times) }
