import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from '../src/core/graph.mjs'
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`)
// Zachary's karate club (1977), the standard reference network. Expected values are the published NetworkX ones.
const club = G.makeGraph(34, '0-1 0-2 0-3 0-4 0-5 0-6 0-7 0-8 0-10 0-11 0-12 0-13 0-17 0-19 0-21 0-31 1-2 1-3 1-7 1-13 1-17 1-19 1-21 1-30 2-3 2-7 2-8 2-9 2-13 2-27 2-28 2-32 3-7 3-12 3-13 4-6 4-10 5-6 5-10 5-16 6-16 8-30 8-32 8-33 9-33 13-33 14-32 14-33 15-32 15-33 18-32 18-33 19-33 20-32 20-33 22-32 22-33 23-25 23-27 23-29 23-32 23-33 24-25 24-27 24-31 25-31 26-29 26-33 27-33 28-31 28-33 29-32 29-33 30-32 30-33 31-32 31-33 32-33'.split(' ').map(e => e.split('-').map(Number)))
test('karate club: size, degree and one component', () => { assert.equal(club.m, 78); assert.equal(G.degree(club)[33], 17); assert.deepEqual(G.components(club).sizes, [34]) })
test('karate club: betweenness matches published values', () => { const b = G.betweenness(club); assert.ok(b.exact); near(b.score[0], 0.43763528, 1e-6); near(b.score[33], 0.30407498, 1e-6); near(b.score[32], 0.14524711, 1e-6) })
test('karate club: PageRank matches published values and sums to 1', () => { const r = G.pageRank(club); near(r[33], 0.10091918, 1e-5); near(r[0], 0.09700179, 1e-5); near(r.reduce((a, b) => a + b), 1, 1e-9) })
test('karate club: clustering average matches', () => { const c = G.clustering(club), v = c.map(x => x ?? 0); near(v.reduce((a, b) => a + b) / 34, 0.5706385, 1e-6); assert.equal(c[11], null) })
test('karate club: communities reach near the known best modularity (0.4198)', () => { const best = Math.max(...[1, 2, 3, 4, 5].map(seed => G.modularity(club, G.communities(club, { seed })))); assert.ok(best > 0.41, String(best)) })
test('two cliques joined by one edge split into two groups; the merge tree joins them last', () => { const e = []; for (const o of [0, 5]) for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) e.push([o + i, o + j]); e.push([0, 5]); const g = G.makeGraph(10, e), c = G.communities(g); assert.equal(new Set(c).size, 2); assert.equal(c[1], c[4]); assert.notEqual(c[1], c[7]); assert.equal(G.mergeOrder(g, c).length, 1) })
test('sampled betweenness stays close to the exact one', () => { const s = G.betweenness(club, { sample: 25, seed: 2 }); assert.equal(s.exact, false); near(s.score[0], 0.4376, 0.12) })
test('shortest path: takes the cheap detour, respects entry costs, avoids nodes, reports no route', () => {
  const near = { 0: [[1, 5], [2, 1]], 1: [[0, 5], [3, 1]], 2: [[0, 1], [3, 1]], 3: [[1, 1], [2, 1]], 4: [] }, n = i => near[i]
  assert.deepEqual(G.shortestPath(n, new Map([[0, 0]]), new Map([[1, 0]])), { path: [0, 2, 3, 1], cost: 3 }); assert.deepEqual(G.shortestPath(n, new Map([[0, 0]]), new Map([[1, 0]]), { avoid: new Set([2]) }).path, [0, 1]); assert.equal(G.shortestPath(n, new Map([[0, 0]]), new Map([[4, 0]])), null); assert.deepEqual(G.shortestPath(n, new Map([[0, 9], [3, 0]]), new Map([[1, 0]])).path, [3, 1]); assert.equal(G.distances(n, 0).get(1), 3)
})
test('layout: finite, connected nodes end up closer than strangers, 3,000 nodes are quick', () => {
  const e = []; for (const o of [0, 20]) for (let i = 0; i < 20; i++) for (let j = i + 1; j < 20; j += 3) e.push([o + i, o + j, 1]); const l = new G.Layout(G.makeGraph(40, e)); while (!l.done) l.step(); const d = (i, j) => Math.hypot(l.x[i] - l.x[j], l.y[i] - l.y[j]); let same = 0, other = 0; for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) { same += d(i, j); other += d(i, j + 20) } assert.ok(Number.isFinite(same) && other > same * 1.5, `${same} ${other}`)
  const big = new G.Layout(G.makeGraph(3000, Array.from({ length: 9000 }, (_, i) => [i % 3000, (i * 7 + 13) % 3000, 0.5]))), t = performance.now(); for (let i = 0; i < 10; i++) big.step(); assert.ok(performance.now() - t < 1500, `${performance.now() - t} ms for 10 steps`)
})
