import test from 'node:test'
import assert from 'node:assert/strict'
import * as S from '../src/core/stats.mjs'
import { rng } from '../src/core/rng.mjs'
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`)

test('entropy: textbook values', () => { near(S.entropy([1, 1, 1, 1]), 2); near(S.entropy([1, 1]), 1); near(S.entropy([5]), 0); near(S.entropy([0.5, 0.25, 0.25]), 1.5); near(S.entropy([3, 3, 0, 0]), 1) })
test('no data is null, never zero', () => { for (const f of [S.entropy, S.hhi, S.gini, S.simpson, S.effectiveCount, S.normalizedEntropy, S.countForShare]) assert.equal(f([]), null, f.name); assert.equal(S.jsd([], [1]), null); assert.equal(S.cosine([0], [1]), null); assert.equal(S.jaccard([], []), null); assert.equal(S.rarefy([], 5), null) })
test('normalized entropy uses the possible categories, not only the present ones', () => { near(S.normalizedEntropy([1, 1, 1, 1]), 1); near(S.normalizedEntropy([1, 1], 16), 0.25) })
test('effective counts: equal categories count fully at every order', () => { for (const q of [0, 1, 2, 3]) near(S.effectiveCount([2, 2, 2, 2, 2], q), 5, 1e-9) ; near(S.effectiveCount([0.5, 0.25, 0.25], 1), 2 ** 1.5); near(S.effectiveCount([0.5, 0.25, 0.25], 2), 1 / 0.375) })
test('HHI and Simpson', () => { near(S.hhi([1, 1, 1, 1]), 0.25); near(S.hhi([9, 1]), 0.82); near(S.simpson([1, 1]), 0.5); near(S.hhi([7]), 1) })
test('Gini: equal is 0, one-takes-all approaches 1, known mixed case', () => { near(S.gini([3, 3, 3]), 0); near(S.gini([1, 2, 3, 4]), 0.25); assert.ok(S.gini([1e-6, 1e-6, 1e-6, 1]) > 0.74) })
test('top shares', () => { near(S.topShare([50, 30, 20], 1), 0.5); near(S.topShare([50, 30, 20], 2), 0.8); assert.equal(S.countForShare([50, 30, 20]), 1); assert.equal(S.countForShare([40, 30, 30]), 2) })
test('Jensen-Shannon: 0 for the same shape, 1 for nothing shared, symmetric, hand-worked case', () => {
  near(S.jsd([1, 2, 3], [2, 4, 6]), 0); near(S.jsd([1, 0], [0, 1]), 1); near(S.jsd([3, 1], [1, 3]), S.jsd([1, 3], [3, 1]))
  const h = p => -p.reduce((s, x) => s + (x ? x * Math.log2(x) : 0), 0); near(S.jsd([0.75, 0.25], [0.25, 0.75]), h([0.5, 0.5]) - (h([0.75, 0.25]) + h([0.25, 0.75])) / 2)
  near(S.jsd(new Map([['a', 1]]), new Map([['a', 5]])), 0)
})
test('cosine and Jaccard', () => { near(S.cosine([1, 0], [1, 1]), Math.SQRT1_2); near(S.cosine([1, 2], [2, 4]), 1); near(S.jaccard(['a', 'b'], ['b', 'c']), 1 / 3) })
test('similarity diversity: identity gives plain effective count; full overlap gives 1', () => {
  const w = [0.5, 0.25, 0.25]; near(S.similarityDiversity(w, i => [[i, 1]]), 2 ** 1.5); near(S.similarityDiversity(w, () => [[0, 1], [1, 1], [2, 1]]), 1)
  const half = S.similarityDiversity([1, 1], i => [[i, 1], [1 - i, 0.5]]); near(half, 1 / 0.75)
})
test('rarefaction matches a simulated draw', () => {
  const counts = [40, 30, 20, 5, 3, 1, 1], r = rng(5), pool = counts.flatMap((c, i) => Array(c).fill(i)); let sum = 0
  for (let k = 0; k < 4000; k++) sum += new Set(r.shuffle(pool).slice(0, 15)).size
  near(S.rarefy(counts, 15), sum / 4000, 0.05); assert.equal(S.rarefy(counts, 1000), 7)
})
test('log-gamma against factorials', () => { near(S.logGamma(6), Math.log(120), 1e-9); near(S.logGamma(0.5), Math.log(Math.sqrt(Math.PI)), 1e-9) })
test('Wilson interval stays inside 0-1 and narrows with evidence', () => { const a = S.wilson(2, 3), b = S.wilson(200, 300); assert.ok(a[0] >= 0 && a[1] <= 1 && a[1] - a[0] > (b[1] - b[0]) * 3); assert.equal(S.wilson(0, 0), null) })
test('seeded random numbers repeat', () => { const a = rng(9), b = rng(9); assert.deepEqual([a(), a(), a()], [b(), b(), b()]); assert.equal(rng(1).weighted([0, 0]), -1) })
