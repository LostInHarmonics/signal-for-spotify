import { rng } from './rng.mjs'

/** An undirected weighted graph in compact form: the neighbours of node i are to[at[i] .. at[i+1]]. Only existing edges take memory. */
export function makeGraph(n, edges) {
  const deg = new Uint32Array(n + 1)
  for (const [a, b] of edges) if (a !== b) { deg[a + 1]++; deg[b + 1]++ }
  for (let i = 1; i <= n; i++) deg[i] += deg[i - 1]
  const fill = deg.slice(), to = new Uint32Array(deg[n]), w = new Float32Array(deg[n])
  for (const [a, b, x = 1] of edges) if (a !== b) { to[fill[a]] = b; w[fill[a]++] = x; to[fill[b]] = a; w[fill[b]++] = x }
  return { n, at: deg, to, w, m: deg[n] / 2 }
}

export function components(g) {
  const id = new Int32Array(g.n).fill(-1), sizes = [], stack = []
  for (let s = 0; s < g.n; s++) {
    if (id[s] >= 0) continue
    let size = 0
    id[s] = sizes.length; stack.push(s)
    while (stack.length) { const v = stack.pop(); size++; for (let k = g.at[v]; k < g.at[v + 1]; k++) if (id[g.to[k]] < 0) { id[g.to[k]] = sizes.length; stack.push(g.to[k]) } }
    sizes.push(size)
  }
  return { id, sizes }
}

export const degree = g => Float64Array.from({ length: g.n }, (_, i) => g.at[i + 1] - g.at[i])

export function pageRank(g, { damping = 0.85, rounds = 100, tolerance = 1e-9 } = {}) {
  let r = new Float64Array(g.n).fill(1 / g.n)
  const out = new Float64Array(g.n)
  for (let i = 0; i < g.n; i++) for (let k = g.at[i]; k < g.at[i + 1]; k++) out[i] += g.w[k]
  for (let t = 0; t < rounds; t++) {
    const next = new Float64Array(g.n)
    let lost = 0, change = 0
    for (let i = 0; i < g.n; i++) { if (!out[i]) { lost += r[i]; continue } for (let k = g.at[i]; k < g.at[i + 1]; k++) next[g.to[k]] += (r[i] * g.w[k]) / out[i] }
    for (let i = 0; i < g.n; i++) { next[i] = (1 - damping) / g.n + damping * (next[i] + lost / g.n); change += Math.abs(next[i] - r[i]) }
    r = next
    if (change < tolerance) break
  }
  return r
}

/**
 * How often a node lies on the shortest route between two others (Brandes), 0 to 1, counting steps rather than weights.
 * With more than `sample` nodes it starts from a random sample of them and scales up; `exact` says which happened.
 */
export function betweenness(g, { sample = 400, seed = 5 } = {}) {
  const { n } = g, score = new Float64Array(n), exact = n <= sample, sources = exact ? Array.from({ length: n }, (_, i) => i) : rng(seed).shuffle(Array.from({ length: n }, (_, i) => i)).slice(0, sample)
  const sigma = new Float64Array(n), dist = new Int32Array(n), delta = new Float64Array(n), order = new Uint32Array(n)
  for (const s of sources) {
    sigma.fill(0); dist.fill(-1); delta.fill(0)
    sigma[s] = 1; dist[s] = 0; order[0] = s
    let head = 0, tail = 1
    while (head < tail) { const v = order[head++]; for (let k = g.at[v]; k < g.at[v + 1]; k++) { const x = g.to[k]; if (dist[x] < 0) { dist[x] = dist[v] + 1; order[tail++] = x } if (dist[x] === dist[v] + 1) sigma[x] += sigma[v] } }
    for (let i = tail - 1; i > 0; i--) { const x = order[i]; for (let k = g.at[x]; k < g.at[x + 1]; k++) { const v = g.to[k]; if (dist[v] === dist[x] - 1) delta[v] += (sigma[v] / sigma[x]) * (1 + delta[x]) } score[x] += delta[x] }
  }
  const scale = n > 2 ? n / sources.length / ((n - 1) * (n - 2)) : 0
  return { score: score.map(x => x * scale), exact, sources: sources.length }
}

/** Share of a node's neighbours that are neighbours of each other. Null when it has fewer than two. */
export function clustering(g) {
  const mark = new Uint8Array(g.n), out = new Array(g.n).fill(null)
  for (let i = 0; i < g.n; i++) {
    const d = g.at[i + 1] - g.at[i]
    if (d < 2) continue
    for (let k = g.at[i]; k < g.at[i + 1]; k++) mark[g.to[k]] = 1
    let links = 0
    for (let k = g.at[i]; k < g.at[i + 1]; k++) { const v = g.to[k]; for (let q = g.at[v]; q < g.at[v + 1]; q++) if (mark[g.to[q]]) links++ }
    for (let k = g.at[i]; k < g.at[i + 1]; k++) mark[g.to[k]] = 0
    out[i] = links / (d * (d - 1))
  }
  return out
}

export function modularity(g, group) {
  let total = 0
  const inside = new Map(), all = new Map(), add = (m, k, v) => m.set(k, (m.get(k) ?? 0) + v)
  for (let i = 0; i < g.n; i++) for (let k = g.at[i]; k < g.at[i + 1]; k++) { total += g.w[k]; add(all, group[i], g.w[k]); if (group[i] === group[g.to[k]]) add(inside, group[i], g.w[k]) }
  let q = 0
  for (const [c, a] of all) q += (inside.get(c) ?? 0) / total - (a / total) ** 2
  return q
}

/** Communities by the Louvain method: move nodes to the neighbouring group that helps most, merge groups, repeat. */
export function communities(g, { seed = 3, resolution = 1 } = {}) {
  const random = rng(seed)
  let group = Uint32Array.from({ length: g.n }, (_, i) => i), cur = { n: g.n, adj: Array.from({ length: g.n }, (_, i) => { const m = new Map(); for (let k = g.at[i]; k < g.at[i + 1]; k++) m.set(g.to[k], (m.get(g.to[k]) ?? 0) + g.w[k]); return m }), self: new Float64Array(g.n) }
  for (let level = 0; level < 20; level++) {
    const { n, adj, self } = cur, c = Uint32Array.from({ length: n }, (_, i) => i), k = new Float64Array(n), tot = new Float64Array(n)
    let m2 = 0
    for (let i = 0; i < n; i++) { k[i] = self[i]; for (const v of adj[i].values()) k[i] += v; tot[i] = k[i]; m2 += k[i] }
    if (!m2) break
    let moved = false
    for (let pass = 0, any = true; any && pass < 30; pass++) {
      any = false
      for (const i of random.shuffle(Array.from({ length: n }, (_, x) => x))) {
        const near = new Map()
        for (const [j, v] of adj[i]) near.set(c[j], (near.get(c[j]) ?? 0) + v)
        const old = c[i]
        tot[old] -= k[i]
        let best = old, top = (near.get(old) ?? 0) - (resolution * tot[old] * k[i]) / m2
        for (const [q, v] of near) { const gain = v - (resolution * tot[q] * k[i]) / m2; if (gain > top + 1e-12) { top = gain; best = q } }
        tot[best] += k[i]
        if (best !== old) { c[i] = best; any = moved = true }
      }
    }
    const names = new Map(); for (let i = 0; i < n; i++) if (!names.has(c[i])) names.set(c[i], names.size)
    group = group.map(x => names.get(c[x]))
    if (!moved || names.size === n) break
    const next = { n: names.size, adj: Array.from({ length: names.size }, () => new Map()), self: new Float64Array(names.size) }
    for (let i = 0; i < n; i++) { const a = names.get(c[i]); next.self[a] += self[i]; for (const [j, v] of adj[i]) { const b = names.get(c[j]); a === b ? next.self[a] += v : next.adj[a].set(b, (next.adj[a].get(b) ?? 0) + v) } }
    cur = next
  }
  return group
}

/** Merges groups that are closest to each other, step by step, giving a tree for zooming out. links: Map "a|b" -> weight. */
export function mergeOrder(g, group) {
  const count = Math.max(...group) + 1, size = new Float64Array(count), link = new Map(), steps = []
  for (let i = 0; i < g.n; i++) { size[group[i]]++; for (let k = g.at[i]; k < g.at[i + 1]; k++) { const a = group[i], b = group[g.to[k]]; if (a < b) link.set(a + '|' + b, (link.get(a + '|' + b) ?? 0) + g.w[k]) } }
  const alive = new Set(size.keys())
  while (alive.size > 1 && link.size) {
    let best = null, top = 0
    for (const [k, v] of link) { const [a, b] = k.split('|').map(Number), s = v / (size[a] * size[b]); if (s > top) { top = s; best = [a, b, k] } }
    if (!best) break
    const [a, b] = best
    steps.push([a, b, top]); size[a] += size[b]; alive.delete(b)
    for (const [k, v] of [...link]) { let [x, y] = k.split('|').map(Number); if (x !== b && y !== b) continue; link.delete(k); if (x === b) x = a; if (y === b) y = a; if (x === y) continue; const q = x < y ? x + '|' + y : y + '|' + x; link.set(q, (link.get(q) ?? 0) + v) }
  }
  return steps
}

class Heap {
  constructor() { this.k = []; this.v = [] }
  get size() { return this.k.length }
  push(key, val) { let i = this.k.push(key) - 1; this.v.push(val); while (i) { const p = (i - 1) >> 1; if (this.k[p] <= key) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p } this.k[i] = key; this.v[i] = val }
  pop() {
    const key = this.k[0], val = this.v[0], lk = this.k.pop(), lv = this.v.pop(), n = this.k.length
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && this.k[c + 1] < this.k[c]) c++; if (this.k[c] >= lk) break; this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c } this.k[i] = lk; this.v[i] = lv }
    return [key, val]
  }
}

/**
 * Cheapest route from any of `from` to any of `to`. neighbours(i) yields [j, cost]. from/to: Map node -> cost of entering or leaving there.
 * Returns { path, cost } or null when they are not connected.
 */
export function shortestPath(neighbours, from, to, { avoid = new Set(), limit = 1e6 } = {}) {
  const dist = new Map(), prev = new Map(), done = new Set(), h = new Heap()
  for (const [i, c] of from) if (!avoid.has(i) && c < (dist.get(i) ?? Infinity)) { dist.set(i, c); h.push(c, i) }
  let best = null, cost = Infinity
  while (h.size && done.size < limit) {
    const [d, i] = h.pop()
    if (done.has(i)) continue
    if (d >= cost) break
    done.add(i)
    if (to.has(i) && d + to.get(i) < cost) { cost = d + to.get(i); best = i }
    for (const [j, c] of neighbours(i)) { if (avoid.has(j) || done.has(j)) continue; const x = d + c; if (x < (dist.get(j) ?? Infinity)) { dist.set(j, x); prev.set(j, i); h.push(x, j) } }
  }
  if (best === null) return null
  const path = [best]
  while (prev.has(path[0])) path.unshift(prev.get(path[0]))
  return { path, cost }
}

/** Distances from one start to everything reachable. */
export function distances(neighbours, start) {
  const dist = new Map([[start, 0]]), done = new Set(), h = new Heap()
  h.push(0, start)
  while (h.size) { const [d, i] = h.pop(); if (done.has(i)) continue; done.add(i); for (const [j, c] of neighbours(i)) { const x = d + c; if (x < (dist.get(j) ?? Infinity)) { dist.set(j, x); h.push(x, j) } } }
  return dist
}

/**
 * Force-directed layout. Repulsion uses a quadtree, so 5,000 nodes stay quick. Call step() until `done`; positions are in x and y.
 */
export class Layout {
  constructor(g, { seed = 1, size = null, spread = 30, pull = 0.02, start = null } = {}) {
    const r = rng(seed)
    Object.assign(this, { g, spread, pull, size: size ?? new Float32Array(g.n).fill(1), heat: 1 })
    this.x = new Float32Array(g.n); this.y = new Float32Array(g.n); this.vx = new Float32Array(g.n); this.vy = new Float32Array(g.n)
    const R = spread * Math.sqrt(g.n)
    for (let i = 0; i < g.n; i++) { if (start?.[i]) { this.x[i] = start[i][0]; this.y[i] = start[i][1]; continue } const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R; this.x[i] = Math.cos(a) * d; this.y[i] = Math.sin(a) * d }
    this.deg = degree(g)
  }
  get done() { return this.heat < 0.004 }
  step() {
    const { g, x, y, vx, vy, spread, heat } = this, tree = new Quad(x, y, this.size), k2 = spread * spread
    for (let i = 0; i < g.n; i++) {
      const f = tree.push(i, 0.9)
      vx[i] = (vx[i] + (f[0] * k2 - x[i] * this.pull) * heat) * 0.6; vy[i] = (vy[i] + (f[1] * k2 - y[i] * this.pull) * heat) * 0.6
    }
    for (let i = 0; i < g.n; i++) for (let k = g.at[i]; k < g.at[i + 1]; k++) {
      const j = g.to[k]
      if (j <= i) continue
      const dx = x[j] - x[i], dy = y[j] - y[i], d = Math.sqrt(dx * dx + dy * dy) || 1, s = ((d - spread * (1.6 - g.w[k])) / d) * 0.35 * heat * Math.min(1, 0.3 + g.w[k]), a = s / Math.sqrt(this.deg[i]), b = s / Math.sqrt(this.deg[j])
      vx[i] += dx * a; vy[i] += dy * a; vx[j] -= dx * b; vy[j] -= dy * b
    }
    const cap = spread * 4
    for (let i = 0; i < g.n; i++) { const s = Math.hypot(vx[i], vy[i]); if (s > cap) { vx[i] *= cap / s; vy[i] *= cap / s } x[i] += vx[i]; y[i] += vy[i] }
    this.heat *= 0.985
  }
}

class Quad {
  constructor(x, y, m) {
    this.x = x; this.y = y; this.m = m
    let lo = Infinity, hi = -Infinity
    for (let i = 0; i < x.length; i++) { lo = Math.min(lo, x[i], y[i]); hi = Math.max(hi, x[i], y[i]) }
    const cap = x.length * 4 + 64
    this.child = new Int32Array(cap * 4).fill(-1); this.mass = new Float64Array(cap); this.cx = new Float64Array(cap); this.cy = new Float64Array(cap); this.leaf = new Int32Array(cap).fill(-1); this.count = 1; this.lo = lo; this.span = Math.max(1, hi - lo) * 1.0001; this.out = [0, 0]; this.stack = new Int32Array(512); this.width = new Float64Array(512)
    for (let i = 0; i < x.length; i++) this.add(i)
  }
  grow() { const c = this.mass.length * 2, copy = (T, a, f) => { const b = new T(a.length * 2).fill(f); b.set(a); return b }; this.child = copy(Int32Array, this.child, -1); this.mass = copy(Float64Array, this.mass, 0); this.cx = copy(Float64Array, this.cx, 0); this.cy = copy(Float64Array, this.cy, 0); this.leaf = copy(Int32Array, this.leaf, -1); return c }
  add(i) {
    let n = 0, x0 = this.lo, y0 = this.lo, w = this.span
    for (let depth = 0; ; depth++) {
      const m = this.m[i], t = this.mass[n] + m, empty = this.mass[n] === 0
      this.cx[n] = (this.cx[n] * this.mass[n] + this.x[i] * m) / t; this.cy[n] = (this.cy[n] * this.mass[n] + this.y[i] * m) / t; this.mass[n] = t
      if (empty) { this.leaf[n] = i; return }
      if (depth > 40) return
      const o = this.leaf[n]
      w /= 2
      if (o >= 0) { this.leaf[n] = -1; const q = (this.x[o] >= x0 + w ? 1 : 0) + (this.y[o] >= y0 + w ? 2 : 0), c = this.node(n, q); this.leaf[c] = o; this.mass[c] = this.m[o]; this.cx[c] = this.x[o]; this.cy[c] = this.y[o] }
      const q = (this.x[i] >= x0 + w ? 1 : 0) + (this.y[i] >= y0 + w ? 2 : 0)
      if (q & 1) x0 += w
      if (q & 2) y0 += w
      n = this.node(n, q)
    }
  }
  node(n, q) { if (this.child[n * 4 + q] < 0) { if (this.count + 1 >= this.mass.length) this.grow(); this.child[n * 4 + q] = this.count++ } return this.child[n * 4 + q] }
  /** Push on node i from everything else; far-away clusters act as one point. */
  push(i, theta) {
    const xi = this.x[i], yi = this.y[i], s = this.stack, W = this.width
    let top = 0, fx = 0, fy = 0
    s[0] = 0; W[0] = this.span; top = 1
    while (top) {
      const n = s[--top], w = W[top]
      if (this.leaf[n] === i || !this.mass[n]) continue
      const dx = xi - this.cx[n], dy = yi - this.cy[n], d2 = dx * dx + dy * dy + 1
      if (this.leaf[n] >= 0 || w * w < theta * theta * d2) { const f = (this.mass[n] / d2); fx += dx * f / Math.sqrt(d2) ; fy += dy * f / Math.sqrt(d2); continue }
      for (let q = 0; q < 4; q++) { const c = this.child[n * 4 + q]; if (c >= 0) { s[top] = c; W[top++] = w / 2 } }
    }
    this.out[0] = fx; this.out[1] = fy
    return this.out
  }
}
