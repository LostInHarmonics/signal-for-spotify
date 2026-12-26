import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/core/engine.mjs'
import { MemoryStore } from '../src/core/store.mjs'
import { createApi } from '../src/worker/api.mjs'
import { bigListener } from '../src/core/fixture-big.mjs'
import { fingerprint, expected, sinceThen } from '../src/core/fingerprint.mjs'
import { genreTable } from '../src/core/explore.mjs'
import { totals } from '../src/core/aggregate.mjs'
import { periodStats } from '../src/core/dna.mjs'
import { Neighbours } from '../src/core/genres.mjs'
import { listener } from './fixtures.mjs'
const world = pick => { const c = listener({ artists: 100, days: 100, perDay: 30, genres: 10, pick }); c.genres.nbr = Neighbours.from(Array.from({ length: 10 }, (_, g) => [[(g + 1) % 10, .5, 5]])); c.genres.size = new Uint32Array(10).fill(50); c.genres.artists = 500; c.genres.meta = Array.from({ length: 10 }, (_, g) => ['g' + g, g * 100, g * 1000, 100, '#808080', '', '', 'g' + g, '', g + 1]); return c }
const make = (c, o) => { const t = totals(c.table, c.dict, 0, c.table.n); return fingerprint(c, t, genreTable(c, t), o) }
const words = f => JSON.stringify([f.sub, f.tiles, f.sections])

test('its headline numbers are the same ones Overview shows', () => {
  const c = world((d, r) => r.int(60)), f = make(c), m = periodStats(c, { from: -Infinity, to: Infinity }, { runs: 0 }).metrics
  assert.ok(Math.abs(f.raw.bits - m.entropy.value) < 1e-9); assert.ok(Math.abs(f.raw.sim - m.genresSim.value) < 1e-9); assert.ok(Math.abs(f.raw.hhi - m.artistHhi.value) < 1e-9); assert.equal(f.raw.plays, 3000)
})
test('one favorite is named, with what changes without them', () => {
  const f = make(world((d, r) => r() < .5 ? 7 : r.int(60))), s = f.sections.find(x => x.title === 'How concentrated your artists are'); assert.match(f.sections[0].text[0], /Artist 7 alone takes 5\d%/); assert.equal(s.bars[0][0], 'Artist 7'); assert.match(s.text[1], /Without Artist 7/); assert.equal(f.raw.top[0], 'Artist 7')
})
test('no history shape breaks it or leaves holes in the text', () => {
  for (const pick of [() => 3, (d, r) => r.int(2), (d, r) => r.int(100), (d, r) => 10 * r.int(10)]) { const f = make(world(pick)); assert.doesNotMatch(words(f), /NaN|undefined|Infinity|null/); assert.ok(f.sections.every(s => s.text.length || s.items || s.bars)) }
  const c = world((d, r) => r.int(20)); c.genres.of = c.genres.of.map(() => null); assert.doesNotMatch(words(make(c)), /NaN|undefined|Infinity|null/)
  const v = world((d, r) => r.int(20)); v.dict.artists.rows[2].n = 'Various Artists'; v.dict.artists.rows[3].n = null; assert.doesNotMatch(words(make(v)), /Various|null/)
})
test('what to expect of a genre comes from the ones closest to it', () => {
  const meta = Array.from({ length: 30 }, (_, g) => ['g', g < 15 ? 1 : 1000, 1, 1, '#808080', '', '', '', '', 5]), e = expected(meta, Float64Array.from(meta, (_, g) => g < 15 ? 40 : 0), new Uint32Array(30).fill(100), 10); assert.ok(e[0] > .39 && e[0] < .41); assert.ok(e[20] < .01)
})
test('every refresh is kept, says what changed, and only the last twelve stay', async () => {
  const b = bigListener({ plays: 20000, songs: 1500, artists: 400, genres: 200 }), store = new MemoryStore(); let now = Date.UTC(2026, 0, 1); const e = await Engine.open({ store, now: () => now }), api = createApi(e)
  await assert.rejects(api.makeFingerprint(), /no listening history/); e.dict = b.dict; e.table = b.table; await assert.rejects(api.makeFingerprint(), /genre map/)
  e.loadGenres = async () => ({ ...b.genres, meta: Array.from({ length: 200 }, (_, i) => ['genre ' + i, i, i * 7 % 90, 1, '#ffffff', null, null, 'g' + i, null, i + 1]), artists: 400, scanned: 200 })
  const one = await api.makeFingerprint(); assert.equal(one.since, null); now += 1000; const two = await api.makeFingerprint(); assert.equal(two.since.at, one.made); assert.equal(two.since.plays, 0); assert.deepEqual(two.since.fresh, [])
  for (let i = 0; i < 13; i++) { now += 1000; await api.makeFingerprint() } const l = await api.fingerprints(); assert.equal(l.length, 12); assert.equal(l.at(-1).made, now); assert.ok(l.every((x, i) => !i || x.made > l[i - 1].made))
})
test('changes name new artists and genres, and an older kind is not compared', () => {
  const meta = [['a'], ['b'], ['c']], raw = (plays, genres, top) => ({ raw: { plays, minutes: plays, bits: 1, eff: 2, sim: 2, hhi: 5, genres, top }, made: 1 }), s = sinceThen(raw(9, [0, 2], ['X', 'Y']), raw(5, [0], ['X']), meta); assert.equal(s.plays, 4); assert.deepEqual(s.fresh, ['c']); assert.deepEqual(s.artists, ['Y']); assert.equal(sinceThen(raw(9, [], []), { tiles: [] }, meta), null)
})
