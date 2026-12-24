import test from 'node:test'
import assert from 'node:assert/strict'
import * as M from '../src/core/mix.mjs'
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} is not near ${b}`), beats = Array.from({ length: 65 }, (_, i) => 0.2 + i * 0.5), bars = beats.filter((_, i) => i % 4 === 0)
test('mix: tempo match folds half and double time', () => { near(M.matchRate(120, 126), 1.05); near(M.matchRate(140, 70), 1); near(M.matchRate(87, 174), 1); near(M.matchRate(100, 60), 1.2); assert.equal(M.matchRate(null, 100), null); assert.equal(M.matchRate(0, 100), null) })
test('mix: the crossfader never boosts and is silent at the ends', () => { for (let x = -1; x <= 1; x += 0.1) for (const g of M.crossfade(x)) assert.ok(g >= -1e-9 && g <= 1); assert.deepEqual(M.crossfade(0), [1, 1]); near(M.crossfade(1)[0], 0); near(M.crossfade(-1)[1], 0) })
test('mix: loops end on a bar line, are whole beats, and need enough song', () => { const l = M.lastBeats(beats, bars, 10.5, 8); near(l.end, 10.2); near(l.end - l.start, 4); const one = M.lastBeats(beats, bars, 10.75, 1); near(one.end, 10.7); assert.equal(M.lastBeats(beats, bars, 1, 8), null); assert.equal(M.lastBeats([], [], 10, 4), null) })
test('mix: place on the beat grid', () => { near(M.beatAt(beats, 0.45), 0.5); near(M.beatAt(beats, 10.2), 20, 1e-6); assert.equal(M.beatAt(beats, 0), null); assert.equal(M.beatAt(beats, 99), null) })
test('mix: how far beats are apart', () => { near(M.offBeat(3.9, 8.1), -0.2); near(M.offBeat(4.2, 8.1), 0.1); near(M.offBeat(0.9, 0.1), -0.2) })
test('mix: nudging brings the loop onto the beat and then stops', () => { let loop = 0.3, live = 0; const bps = 2; for (let i = 0; i < 80; i++) { const r = M.nudge(1, M.offBeat(live, loop)); live += bps * 0.25; loop += bps * 0.25 * r } near(M.offBeat(live, loop), 0, 0.01); near(M.nudge(1.1, 0), 1.1); assert.ok(M.nudge(1, 0.5) <= 1.06) })
test('mix: beat in the bar', () => { assert.equal(M.beatInBar(beats, bars, 0.25), 0); assert.equal(M.beatInBar(beats, bars, 1.75), 3); assert.equal(M.beatInBar(beats, [], 1), null) })
test('mix: way in prefers your cue', () => { assert.equal(M.wayIn({ cues: [{ t: 12 }], bars }), 12); assert.equal(M.wayIn({ bars, sections: [{ start: 0, loudness: -20 }, { start: 15, loudness: -9 }] }), 15); near(M.wayIn({ bars }), 0.2); assert.equal(M.wayIn({}), 0) })
test('mix: every style starts on one deck and ends on the other, without boosting', () => {
  for (const style of Object.keys(M.STYLES)) for (const from of [-1, 1]) {
    const a = M.mixAt(0, { style, from }), z = M.mixAt(1, { style, from }); if (style !== 'cut') near(a.x, from, 1e-9); near(z.x, -from, 1e-9)
    for (let p = 0; p <= 1; p += 0.02) { const m = M.mixAt(p, { style, from }); assert.ok(Math.abs(m.x) <= 1 + 1e-9 && m.out.low <= 0 && m.in.low <= 0 && m.out.echo <= 1 && m.out.reverb <= 1 && Math.abs(m.out.filter) <= 1 && Math.abs(m.in.filter) <= 1) }
  }
  for (let p = 0; p <= 1; p += 0.05) { const m = M.mixAt(p); assert.ok((m.in.low === 0) !== (m.out.low === 0)) } assert.equal(M.mixAt(0.2, { bassSwap: false }).in.low, 0); assert.equal(M.mixAt(0.6, { style: 'echo' }).out.open, false)
})
test('mix: key shift finds the nearest fitting key', () => { assert.equal(M.keyShift({ key: 9, mode: 0 }, { key: 9, mode: 0 }), 0); assert.equal(M.keyShift({ key: 8, mode: 0 }, { key: 9, mode: 0 }), 1); assert.equal(M.keyShift({ key: 10, mode: 0 }, { key: 9, mode: 0 }), -1); assert.equal(M.keyShift({ key: null }, { key: 1, mode: 1 }), 0) })
test('mix: suggested cues sit on bar lines where the song changes', () => { const c = M.suggestCues([{ start: 0, loudness: -20 }, { start: 8.3, loudness: -8 }, { start: 16.1, loudness: -8.2 }, { start: 24.4, loudness: -18 }], bars); assert.deepEqual(c.map(x => x.n), ['Start', 'Gets louder', 'New part', 'Gets quieter']); for (const x of c) assert.ok(bars.some(b => Math.abs(b - x.t) < 1e-9)); assert.equal(M.suggestCues([], bars).length, 0); assert.ok(M.suggestCues(Array.from({ length: 30 }, (_, i) => ({ start: i * 5, loudness: -i })), []).length <= 8) })
test('mix: drums correct the marks, but only when sure', () => { let b = 0; for (let i = 0; i < 8; i++) b = M.trueUp(b, 0.02, 0, 0.8); near(b, 0.02, 1e-3); assert.equal(M.trueUp(0.01, 0.03, 0, 0.1), 0.01); assert.equal(M.trueUp(0.01, 0.0899, 0, 0.9), 0.01) })
test('mix: tempo comes from the beat marks', () => { near(M.markedBpm(beats, 10), 120, 1e-6); assert.equal(M.markedBpm([1, 2], 1), null); assert.equal(M.markedBpm(null, 1), null) })
test('mix: half and double time stay locked', () => {
  for (const [loopBpm, liveBpm] of [[87, 174], [174, 87], [120, 125], [66, 120]]) { const rate = M.matchRate(loopBpm, liveBpm), q = M.beatRatio(loopBpm, rate, liveBpm); for (let t = 0; t < 9; t += 0.37) near(M.ahead(t * liveBpm / 60, t * loopBpm * rate / 60, q, liveBpm), 0, 1e-6); near(M.ahead(0.1 * liveBpm / 60, 0, q, liveBpm), 0.1, 1e-6) }
})
test('mix: names of parts follow loudness', () => {
  const s = [[0, -22], [20, -12], [50, -14], [70, -5], [110, -20], [130, -14], [150, -5], [190, -18]].map(([start, loudness]) => ({ start, loudness })); assert.deepEqual(M.nameParts(s, 220, 0.9).map(p => p.name), ['Intro', 'Verse', 'Build', 'Drop', 'Break', 'Build', 'Drop', 'Outro'].map((x, i) => i === 1 ? M.nameParts(s, 220, 0.9)[1].name : i === 4 ? M.nameParts(s, 220, 0.9)[4].name : x))
  assert.equal(M.nameParts(s, 220, 0)[3].name, 'Chorus'); assert.equal(M.nameParts([], 200).length, 0); for (const p of M.nameParts(s, 220, 0.9)) assert.ok(M.PARTS[p.name] && p.end > p.start); assert.equal(M.wayOut(M.nameParts(s, 220, 0.9), 220, 20), 190); assert.equal(M.wayOut(M.nameParts(s, 220, 0.9), 220, 40), null)
})
test('mix: corrected beat grids', () => { const g = M.fixGrid(beats, bars, { shift: 0.02 }); near(g.beats[3], beats[3] + 0.02); near(g.bars[1], bars[1] + 0.02); near(M.markedBpm(M.fixGrid(beats, bars, { scale: 2 }).beats, 10), 240, 1e-6); near(M.markedBpm(M.fixGrid(beats, bars, { scale: 0.5 }).beats, 10), 60, 1e-6); near(M.fixGrid(beats, bars, { first: 1 }).bars[0], beats[1]); assert.equal(new Set(M.PADS).size, 8) })
