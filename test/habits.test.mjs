import test from 'node:test'
import assert from 'node:assert/strict'
import * as H from '../src/core/habits.mjs'
import { EventTable } from '../src/core/events.mjs'
import { DAY } from '../src/core/time.mjs'
const clockOf = t => new LocalClock(t.end[0], t.end[t.n - 1], () => 0)
import { rng } from '../src/core/rng.mjs'
import { LocalClock } from '../src/core/time.mjs'
import { listener, T0 } from './fixtures.mjs'
const ev = rows => EventTable.from(rows.map(([day, tr, ms = 2e5, hour = 12]) => ({ end: T0 + day * DAY + hour * 36e5, ms, tr, src: 1 })))
test('songs you leave early: certain ones first, unknown lengths counted apart', () => {
  const rows = []; for (let i = 0; i < 50; i++) { rows.push([i, 0, i < 40 ? 4e4 : 2e5]); rows.push([i, 1, 2e5]) } for (let i = 0; i < 6; i++) rows.push([i, 2, i < 5 ? 4e4 : 2e5]); rows.push([1, 3, 1e4], [2, 3, 1e4]); rows.push([3, 4, 4e4])
  const r = H.skips(ev(rows), [{ d: 2e5 }, { d: 2e5 }, { d: 2e5 }, { d: 2e5 }, { d: null }])
  assert.deepEqual(r.songs.map(x => x.t), [0, 2]); assert.equal(r.songs[0].share, 0.8); assert.ok(r.songs[0].sure > r.songs[1].sure); assert.equal(r.unknown, 1); assert.ok(Math.abs(r.songs[0].stop - 0.2) < 1e-9)
})
test('attachment: days from the first play to five plays in two weeks', () => {
  const rows = []; for (let d = 0; d < 400; d += 3) rows.push([d, 0]); for (const d of [100, 101, 102, 103, 104, 150, 151, 152, 153, 154]) rows.push([d, 1]); rows.push([100, 2]); for (const d of [300, 301, 302, 303, 304, 305, 306, 307, 308]) rows.push([d, 2]); for (let k = 0; k < 10; k++) rows.push([100 + k * 25, 3])
  const r = H.attachment(ev(rows), 4); assert.equal(r.songs, 2); assert.equal(r.never, 1); assert.deepEqual(r.slow.map(x => [x.t, Math.round(x.days)]), [[2, 204]]); assert.equal(r.median, (4 + 204) / 2); assert.equal(r.bars.reduce((s, b) => s + b.n, 0), 2)
})
test('what belongs to the night is found, a single binge is not, and chance alone finds little', () => {
  const r = rng(5), rows = []; for (let d = 0; d < 300; d++) for (const hour of [2, 9, 15, 21]) { for (let k = 0; k < 4; k++) rows.push([d, 2 + r.int(30), 2e5, hour + k / 10]); if (r() < (hour === 2 ? 0.5 : 0.1)) rows.push([d, 0, 2e5, hour + 0.5]) } for (let k = 0; k < 80; k++) rows.push([50, 1, 6e4, 3 + k / 100])
  const songs = Array.from({ length: 40 }, (_, i) => ({ ar: [i] })), t = ev(rows), g = H.distinctive(t, songs, clockOf(t), { by: 'hours' })
  assert.equal(g[0].list[0].key, 0); assert.ok(g[0].list[0].z > 5); assert.ok(!g[0].list.some(x => x.key === 1)); assert.ok(g.slice(1).reduce((s, x) => s + x.list.length, 0) <= 1); assert.ok(g[0].list[0].times > 3)
})
test('seasons and weekends follow the calendar', () => { const songs = [{ ar: [0] }, { ar: [1] }], rows = []; for (let d = 0; d < 366; d++) for (let k = 0; k < 2; k++) rows.push([d, new Date(T0 + d * DAY).getUTCMonth() === 6 ? 1 : 0]); const t = ev(rows), g = H.distinctive(t, songs, clockOf(t), { by: 'seasons' }); assert.equal(g[2].list[0].key, 1); assert.equal(H.splitNames('seasons')[2], 'Summer'); const w = H.distinctive(t, songs, clockOf(t), { by: 'week' }); assert.ok(Math.abs(w[1].plays / (w[0].plays + w[1].plays) - 2 / 7) < 0.01) })
test('drift: 0 for the same taste, 1 for nothing in common, blank when there is too little', () => {
  const l = listener({ artists: 20, days: 300, pick: (d, r) => d < 100 ? r.int(10) : d < 200 ? r.int(20) : 10 + r.int(10) }), w = (a, b) => [T0 + a * DAY, T0 + b * DAY], d = H.drift(l.table, l.dict, w(0, 100), [w(0, 100), w(100, 200), w(200, 300), w(400, 500)]); assert.ok(d[0] < 1e-9); assert.ok(d[1] > 0.2 && d[1] < 0.5); assert.ok(d[2] > 0.99); assert.equal(d[3], null)
})
test('collaborations', () => { const e = H.collaborations([{ ar: [1, 2] }, { ar: [2, 1, 3] }, { ar: [4] }, { ar: [5, 5] }], new Map([[0, 10], [1, 5], [2, 9], [3, 9]])); assert.deepEqual(e[0], [1, 2, 2, 15]); assert.equal(e.length, 3) })
test('album order against chance', () => { const c = (a, b) => Math.abs(a - b), good = H.sequencing(10, c); assert.ok(good.share > 0.999); const shuffled = [7, 1, 9, 0, 5, 2, 8, 3, 6, 4], bad = H.sequencing(10, (a, b) => Math.abs(shuffled[a] - shuffled[b])); assert.ok(bad.share < 0.2); assert.equal(H.sequencing(3, c), null); assert.equal(H.sequencing(8, () => null), null); assert.ok(Math.abs(H.sequencing(8, () => 1).share - 0.5) < 0.01) })
test('comebacks: learns a real pattern, and says so when there is none', () => {
  const make = real => { const r = rng(9), rows = [], songs = Array.from({ length: 1400 }, (_, i) => ({ d: 2e5, ar: [i] })); for (let t = 0; t < songs.length; t++) { const s = r() * 1900, loved = r() < 0.4, n = loved ? 14 : 7; for (let k = 0; k < n; k++) rows.push([s + r() * 40, t]); for (let q = 1; s + q * 330 < 2600; q++) if (r() < (real ? loved ? 0.45 : 0.04 : 0.2)) for (let k = 0; k < 3; k++) rows.push([s + q * 330 + r() * 30, t]) } return [ev(rows.filter(x => x[0] < 2550)), songs] }
  const now = T0 + 2550 * DAY, a = H.comebacks(...make(true), now), b = H.comebacks(...make(false), now); assert.ok(a.check.auc > 0.68, 'real ' + a.check.auc); assert.ok(a.check.best > a.check.base * 1.4); assert.ok(Math.abs(b.check.auc - 0.5) < 0.09, 'none ' + b.check.auc); assert.ok(a.songs.length && a.songs[0].chance >= a.songs.at(-1).chance); assert.equal(H.comebacks(ev([[1, 0]]), [{}], now), null)
})
test('ranking quality', () => { assert.equal(H.auc([1, 2, 3, 4], [0, 0, 1, 1]), 1); assert.equal(H.auc([4, 3, 2, 1], [0, 0, 1, 1]), 0); assert.equal(H.auc([1, 1, 1, 1], [0, 1, 0, 1]), 0.5); assert.equal(H.auc([1, 2], [1, 1]), null) })
test('sections you replay', () => {
  let r = null; for (let k = 0; k < 3; k++) r = H.addPass(r, 0, 2e5, 2e5); assert.ok(r.n.every(v => v === 3)); assert.deepEqual(H.replayed(r), []); for (let k = 0; k < 5; k++) r = H.addPass(r, 6e4, 9e4, 2e5); const p = H.replayed(r); assert.equal(p.length, 1); assert.ok(Math.abs(p[0].from - 0.3) < 0.011 && Math.abs(p[0].to - 0.45) < 0.011); assert.equal(p[0].times, 8); assert.equal(H.addPass(null, 5, 100, 2e5), null)
})
