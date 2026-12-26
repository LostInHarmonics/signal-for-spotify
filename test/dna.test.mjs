import test from 'node:test'
import assert from 'node:assert/strict'
import { periodStats, sensitivity, overTime, retention, compare, METRICS } from '../src/core/dna.mjs'
import { totals, sessions, firstSeen } from '../src/core/aggregate.mjs'
import { attribute, buildGenreIndex, genresOfArtists, milestone, shrunkShare } from '../src/core/genres.mjs'
import { detectEras, describeEra } from '../src/core/eras.mjs'
import { recall, replayQueue } from '../src/core/memory.mjs'
import { Dictionaries } from '../src/core/dict.mjs'
import { EventTable, SOURCE } from '../src/core/events.mjs'
import { DAY } from '../src/core/time.mjs'
import { listener, context, T0, spotifyId } from './fixtures.mjs'
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`), all = { from: -Infinity, to: Infinity }

test('minutes are never inflated by several artists or overlapping genres', () => {
  const d = new Dictionaries(), [a, b, c] = [1, 2, 3].map(f => d.artists.upsert({ f, n: 'A' + f })), t1 = d.tracks.upsert({ f: 1, n: 'duet', ar: [a, b] }), t2 = d.tracks.upsert({ f: 2, n: 'solo', ar: [c] }), table = EventTable.from([{ end: T0, ms: 6e5, tr: t1, src: 1 }, { end: T0 + 1e6, ms: 3e5, tr: t2, src: 1 }])
  const split = totals(table, d, 0, 2); near(split.artists.get(a), 5); near([...split.artists.values()].reduce((x, y) => x + y), 15); near(split.minutes, 15)
  assert.equal([...totals(table, d, 0, 2, { credit: 'full' }).artists.values()].reduce((x, y) => x + y), 25); assert.equal(totals(table, d, 0, 2, { credit: 'first' }).artists.get(b), undefined)
  const of = [[0, 1], [1], null], size = [10, 90]
  const e = attribute(split.artists, of, size, 'equal'); near(e.weights[0], 2.5); near(e.weights[1], 7.5); near(e.unmapped, 5); near(e.share, 2 / 3)
  const s = attribute(split.artists, of, size, 'specific'); near(s.weights[0], 4.5); near(s.weights[0] + s.weights[1], 10); const f = attribute(split.artists, of, size, 'full'); near(f.weights[0] + f.weights[1], 15)
})
test('a listener with four equal genres measures as exactly that', () => {
  const c = listener({ artists: 4, songs: 1, days: 40, perDay: 4, genres: 4, pick: (d, r, k) => k }), s = periodStats(c, all), m = s.metrics
  near(m.entropy.value, 2, 1e-6); near(m.genresEff.value, 4, 1e-6); near(m.entropyNorm.value, 100, 1e-6); near(m.simpson.value, 0.75, 1e-6); near(m.genreHhi.value, 2500, 1e-4); near(m.artistHhi.value, 2500, 1e-4); near(m.artistsEff.value, 4, 1e-6); near(m.artistGini.value, 0, 1e-9); near(m.genresSim.value, 4, 1e-6)
  assert.equal(m.artistHalf.value, 2); near(m.activeDays.value, 100); near(m.repeatDay.value, 0); near(m.novelty.value, 4 / 160 * 100); assert.equal(m.sessions.value, 40); near(m.steadiness.value, 0, 1e-9)
})
test('every metric has a definition and every result has a status', () => { const s = periodStats(listener({ pick: (d, r) => r.int(40) }), all); for (const { id, formula, explain } of METRICS) { assert.ok(formula && explain); assert.ok(['exact', 'estimate', 'missing'].includes(s.metrics[id]?.status), id) } })
test('an empty period reports nothing rather than zeros', () => { const s = periodStats(listener({ pick: () => 0 }), { from: 1, to: 2 }); assert.equal(s.plays, 0); assert.deepEqual(s.metrics, {}) })
test('resampled ranges contain the measured value', () => { const m = periodStats(listener({ pick: (d, r) => Math.floor(r() ** 2 * 40) }), all).metrics; for (const k of ['entropy', 'artistHhi', 'artistsEff', 'genresEff']) assert.ok(m[k].range[0] <= m[k].value && m[k].value <= m[k].range[1] && m[k].range[1] > m[k].range[0], k + JSON.stringify(m[k])) })
test('exploration velocity: about 0 for steady taste, high when every month is new', () => {
  const steady = periodStats(listener({ days: 180, pick: (d, r) => r.int(40) }), all).metrics.velocity.value, moving = periodStats(listener({ artists: 60, days: 180, pick: (d, r) => Math.floor(d / 30) * 10 + r.int(10) }), all).metrics.velocity.value
  assert.ok(steady < 5, `steady ${steady}`); assert.ok(moving > 90, `moving ${moving}`)
})
test('sensitivity covers all nine combinations; fractional methods keep the total, full counting shows its inflation', () => { const c = listener({ pick: (d, r) => r.int(40) }); c.genres.of = c.genres.of.map(g => [g[0], (g[0] + 1) % 8]); const s = sensitivity(c, all); assert.equal(s.length, 9); for (const x of s) near(x.inflation, x.method === 'full' ? 2 : 1, 1e-9) })
test('monthly variety: silent months are unknown, not zero', () => { const c = listener({ days: 40, pick: (d, r) => r.int(40) }), o = overTime(c, [['a', T0, T0 + 30 * DAY], ['b', T0 + 300 * DAY, T0 + 330 * DAY]]); assert.equal(o[1].artistsEff, null); assert.ok(o[0].per500 > 35 && o[0].per500 <= 40) })
test('artist retention finds the artists that were dropped', () => {
  const c = listener({ artists: 40, days: 720, perDay: 40, genres: 4, pick: (d, r, k) => (k < 20 || d < 30) ? k : k % 20 }), p = retention(c, all, [6]).points[0]; assert.equal(p.of, 40); assert.equal(p.still, 20); near(p.share, 0.5)
})
test('comparing a period with itself shows no change', () => { const s = periodStats(listener({ pick: (d, r) => r.int(40) }), all), k = compare(s, s); near(k.artists.jsd, 0); near(k.genres.cosine, 1); near(k.artists.jaccard, 1); assert.equal(k.metrics.entropy, 0) })
test('sessions split at half an hour of silence', () => { const M = 6e4, t = EventTable.from([10, 14, 44, 80].map((m, i) => ({ end: T0 + m * M, ms: 4 * M, tr: i, src: 1 }))); assert.deepEqual(sessions(t, 0, 4).map(s => s.b - s.a), [3, 1]) })

test('eras: two real changes are found close to where they happened', () => {
  const c = listener({ artists: 60, days: 900, perDay: 12, genres: 6, pick: (d, r) => (d < 300 ? 0 : d < 600 ? 20 : 40) + r.int(20) }), e = detectEras(c, { runs: 100 }); assert.equal(e.eras.length, 3, JSON.stringify(e.eras)); near((e.eras[1].from - T0) / DAY, 300, 29); near((e.eras[2].from - T0) / DAY, 600, 29); assert.ok(e.eras[1].strength > 1 && e.eras[1].pastChance <= 0.05)
  const text = describeEra(c, e.eras[1], e.eras[0]); assert.ok(text.artists.every(([a]) => a >= 20 && a < 40))
})
test('eras: steady taste gives a single era', () => { let wrong = 0; for (let s = 1; s <= 30; s++) wrong += detectEras(listener({ days: 900, seed: s, pick: (d, r) => r.int(40) }), { runs: 100 }).eras.length > 1; assert.ok(wrong <= 4, `${wrong} of 30 steady histories were split`) })
test('eras: too little history says so', () => assert.ok(detectEras(listener({ days: 40, pick: () => 1 })).reason))

test('memory: a chosen day shows exactly its plays; days outside the history are not claimed as silent', () => {
  const c = listener({ days: 50, pick: (d, r) => d % 40 }), r = recall(c, { from: T0 + 7 * DAY, to: T0 + 8 * DAY }, { liked: [{ at: T0 + 7.5 * DAY, tr: 1 }, { at: null, tr: 2 }] })
  assert.equal(r.plays, 20); assert.deepEqual(r.topArtists.map(x => x[0]), [7]); assert.equal(r.liked.length, 1); assert.equal(r.newArtistCount, 1); assert.equal(recall(c, { from: T0 - 9 * DAY, to: T0 - 8 * DAY }).inRange, false); assert.equal(recall(c, { from: T0 + 7 * DAY, to: T0 + 7 * DAY + 1 }).inRange, true)
})
test('replay queue keeps the original order and counts unplayable songs', () => { const c = listener({ days: 3, pick: (d, r) => r.int(40) }); c.dict.tracks.rows[c.table.tr[0]].s = []; const q = replayQueue(c, all); assert.ok(q.missing >= 1); assert.equal(q.songs.length + q.missing, 60); assert.equal(q.songs[0], c.table.tr[[...c.table.tr].findIndex(t => c.dict.tracks.rows[t].s.length)]); const mix = replayQueue(c, all, { mode: 'mix', limit: 20 }).songs; assert.equal(new Set(mix).size, 20) })

test('genre index: likeness is shared artists over the geometric mean of sizes', async () => {
  const meta = ['a', 'b', 'c', 'd'].map(s => [s, 0, 0, 100, '#000000', '', '', s, '']), ids = (...n) => n.map(spotifyId).join(''), packed = new Map([['a', ids(1, 2, 3, 4)], ['b', ids(3, 4, 5, 6)], ['c', ids(9, 9)]]), g = await buildGenreIndex(meta, packed)
  assert.deepEqual(g.nbr.get(0), [[1, 0.5, 2]]); assert.deepEqual(g.nbr.get(2), []); assert.equal(g.size[2], 1); assert.equal(g.scanned, 3); assert.equal(g.artists, 7)
  const d = new Dictionaries(); d.artists.upsert({ f: 1, s: [spotifyId(3), spotifyId(1)] }); d.artists.upsert({ f: 2, s: [spotifyId(77)] }); assert.deepEqual(await genresOfArtists(d.artists, meta, packed), [[0, 1], null]); const stream = { size: 3, each: async f => { for (const k of ['c', 'b', 'a']) f(k, packed.get(k)) } }; assert.deepEqual(await genresOfArtists(d.artists, meta, stream), [[0, 1], null]); const again = await buildGenreIndex(meta, stream); assert.deepEqual(again.nbr.get(0), g.nbr.get(0)); assert.ok(Math.abs(g.nbr.between(1, 0) - 0.5) < 1e-6 && g.nbr.between(0, 2) === 0)
})
test('milestones and small-genre correction', () => { assert.equal(milestone(1, 10).got, 'Bronze'); assert.deepEqual(milestone(4, 10), { got: 'Silver', next: { name: 'Gold', need: 1 } }); assert.deepEqual(milestone(10, 10), { got: 'Completionist', next: null }); assert.equal(milestone(0, 0), null); assert.ok(shrunkShare(2, 3, 0.02) < shrunkShare(200, 300, 0.02)) })
