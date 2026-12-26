/**
 * Diversity, concentration and distance measures. Pure functions over arrays of non-negative weights (usually minutes).
 * They return null, never 0, when there is nothing to measure, so "no data" cannot be mistaken for a real zero.
 */
/** Accepts any iterable; one-shot iterators are read once into a list. */
const list = w => Array.isArray(w) || ArrayBuffer.isView(w) ? w : Array.from(w)
const positive = w => {
  let n = 0, sum = 0
  for (const x of w) if (x > 0) { n++; sum += x }
  return { n, sum }
}

/** Shannon entropy in bits: -sum p log2 p. */
export function entropy(w) {
  w = list(w)
  const { sum } = positive(w)
  if (!sum) return null
  let h = 0
  for (const x of w) if (x > 0) { const p = x / sum; h -= p * Math.log2(p) }
  return Math.max(0, h)
}

/** Entropy as a share of its maximum. `categories` is how many were possible; by default the ones present. */
export function normalizedEntropy(w, categories = positive(w).n) {
  const h = entropy(w)
  if (h === null) return null
  return categories > 1 ? h / Math.log2(categories) : 0
}

/** Hill number: how many equally common categories would be this diverse. q=1 follows Shannon, q=2 follows Simpson. */
export function effectiveCount(w, q = 1) {
  w = list(w)
  const { sum, n } = positive(w)
  if (!sum) return null
  if (q === 0) return n
  if (q === 1) return 2 ** entropy(w)
  let s = 0
  for (const x of w) if (x > 0) s += (x / sum) ** q
  return s ** (1 / (1 - q))
}

/** Herfindahl-Hirschman Index on the 0-1 scale: sum p squared. Multiply by 10,000 for the usual points. */
export function hhi(w) {
  w = list(w)
  const { sum } = positive(w)
  if (!sum) return null
  let s = 0
  for (const x of w) if (x > 0) s += (x / sum) ** 2
  return s
}

/** Entropy and HHI of a list of numbers in one go, for loops that need both many times. */
export function spreadOf(w) {
  let sum = 0; for (let i = 0; i < w.length; i++) if (w[i] > 0) sum += w[i]
  if (!sum) return [null, null]
  let h = 0, s = 0
  for (let i = 0; i < w.length; i++) if (w[i] > 0) { const p = w[i] / sum; h -= p * Math.log2(p); s += p * p }
  return [Math.max(0, h), s]
}

/** Gini-Simpson index: the chance that two random minutes come from different categories. */
export const simpson = w => { const h = hhi(w); return h === null ? null : 1 - h }

/** Gini coefficient over the categories present. 0 = all equal, near 1 = one category has nearly everything. */
export function gini(w) {
  const v = Float64Array.from(w).filter(x => x > 0).sort()
  if (!v.length) return null
  let sum = 0, ranked = 0
  for (let i = 0; i < v.length; i++) { sum += v[i]; ranked += (i + 1) * v[i] }
  return (2 * ranked) / (v.length * sum) - (v.length + 1) / v.length
}

/** Share of the total held by the largest n categories. */
export function topShare(w, n) {
  const v = Float64Array.from(w).filter(x => x > 0).sort().reverse()
  if (!v.length) return null
  let sum = 0, top = 0
  for (let i = 0; i < v.length; i++) { sum += v[i]; if (i < n) top += v[i] }
  return top / sum
}

/** How many of the largest categories make up `share` of the total. */
export function countForShare(w, share = 0.5) {
  const v = Float64Array.from(w).filter(x => x > 0).sort().reverse()
  if (!v.length) return null
  const goal = v.reduce((a, b) => a + b, 0) * share
  let sum = 0
  for (let i = 0; i < v.length; i++) if ((sum += v[i]) >= goal - 1e-9) return i + 1
  return v.length
}

const toMap = d => d instanceof Map ? d : new Map(Array.from(d, (v, i) => [i, v]))
const total = m => { let s = 0; for (const v of m.values()) if (v > 0) s += v; return s }

/** Jensen-Shannon divergence in bits, 0 (same) to 1 (nothing shared). Takes arrays or Maps of weights. */
export function jsd(a, b) {
  const p = toMap(a), q = toMap(b), sp = total(p), sq = total(q)
  if (!sp || !sq) return null
  let d = 0
  for (const [k, v] of p) if (v > 0) { const x = v / sp, m = (x + Math.max(0, q.get(k) ?? 0) / sq) / 2; d += (x * Math.log2(x / m)) / 2 }
  for (const [k, v] of q) if (v > 0) { const y = v / sq, m = (y + Math.max(0, p.get(k) ?? 0) / sp) / 2; d += (y * Math.log2(y / m)) / 2 }
  return Math.min(1, Math.max(0, d))
}

/** The same for two plain arrays, looking only at the given places. */
export function jsdAt(places, p, q) {
  let sp = 0, sq = 0; for (const k of places) { if (p[k] > 0) sp += p[k]; if (q[k] > 0) sq += q[k] }
  if (!sp || !sq) return null
  let d = 0
  for (const k of places) { const x = p[k] > 0 ? p[k] / sp : 0, y = q[k] > 0 ? q[k] / sq : 0, m = (x + y) / 2; if (x > 0) d += x * Math.log2(x / m) / 2; if (y > 0) d += y * Math.log2(y / m) / 2 }
  return Math.min(1, Math.max(0, d))
}

export function cosine(a, b) {
  const p = toMap(a), q = toMap(b)
  let dot = 0, x = 0, y = 0
  for (const [k, v] of p) { x += v * v; const o = q.get(k); if (o) dot += v * o }
  for (const v of q.values()) y += v * v
  return x && y ? dot / Math.sqrt(x * y) : null
}

export function jaccard(a, b) {
  const p = new Set(a), q = new Set(b)
  if (!p.size && !q.size) return null
  let both = 0
  for (const k of p) if (q.has(k)) both++
  return both / (p.size + q.size - both)
}

/**
 * Diversity that treats similar categories as partly the same (Leinster & Cobbold 2012, order 1).
 * neighbours(i) yields [j, similarity 0-1] for every j with similarity above 0, including i itself at 1.
 */
export function similarityDiversity(w, neighbours) {
  const m = toMap(w), sum = total(m)
  if (!sum) return null
  let h = 0
  for (const [i, v] of m) {
    if (!(v > 0)) continue
    let z = 0
    for (const [j, s] of neighbours(i)) { const o = m.get(j); if (o > 0) z += (s * o) / sum }
    h -= (v / sum) * Math.log(Math.max(z, v / sum))
  }
  return Math.exp(h)
}

/** Expected number of distinct categories in a random draw of n plays (Hurlbert rarefaction), to compare periods of unequal length. */
export function rarefy(counts, n) {
  let N = 0
  for (const c of counts) N += c
  if (!N) return null
  if (n >= N) return positive(counts).n
  const lg = x => logGamma(x + 1), base = lg(N) - lg(N - n)
  let s = 0
  for (const c of counts) if (c > 0) s += N - c < n ? 1 : 1 - Math.exp(lg(N - c) - lg(N - c - n) - base)
  return s
}

export function logGamma(x) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]
  let y = x, sum = 1.000000000190015
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5)
  for (const c of g) sum += c / ++y
  return -t + Math.log((2.5066282746310005 * sum) / x)
}

export function quantile(sorted, q) {
  if (!sorted.length) return null
  const at = (sorted.length - 1) * q, i = Math.floor(at)
  return sorted[i] + (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]) * (at - i)
}

export const mean = v => v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
export const deviation = v => {
  if (v.length < 2) return null
  const m = mean(v)
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1))
}

/**
 * Range the statistic falls in when whole blocks (days) are resampled with replacement. Days, not plays, because plays within a day belong together.
 * measure(indices) gets the chosen block numbers.
 */
export function bootstrap(blocks, measure, { runs = 200, random, level = 0.9 }) {
  if (blocks < 5) return null
  const out = []
  for (let r = 0; r < runs; r++) {
    const v = measure(Int32Array.from({ length: blocks }, () => random.int(blocks)))
    if (v !== null) out.push(v)
  }
  if (out.length < runs / 2) return null
  out.sort((a, b) => a - b)
  return [quantile(out, (1 - level) / 2), quantile(out, 1 - (1 - level) / 2)]
}

/** Wilson score interval for k of n. Keeps "2 of 3 artists" from looking as sure as "200 of 300". */
export function wilson(k, n, z = 1.645) {
  if (!n) return null
  const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), s = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))
  return [Math.max(0, (c - s) / d), Math.min(1, (c + s) / d)]
}
