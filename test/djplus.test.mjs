import test from 'node:test'
import assert from 'node:assert/strict'
import * as M from '../src/core/mix.mjs'
import * as C from '../src/dj/midi.mjs'
import { drawnCurve, smartShuffle } from '../src/core/harmony.mjs'
const beats = Array.from({ length: 400 }, (_, i) => i * 0.5), bars = beats.filter((_, i) => i % 4 === 0), lines = (...t) => t.map(x => ({ t: x, words: 'la' }))
test('singing: only from timed lyrics; unknown stays unknown', () => { assert.equal(M.vocalSpans([]), null); assert.equal(M.vocalSpans([{ t: 3, words: '♪' }]), null); assert.deepEqual(M.vocalSpans([...lines(10, 13, 16), { t: 18, words: '♪' }, ...lines(40)]), [[10, 18], [40, 47]]); assert.equal(M.sungIn(null, 0, 9), null); assert.equal(M.sungIn([[10, 18]], 5, 12), 2) })
test('a loop and an entry without singing are found, close to where they were wanted', () => {
  const spans = [[30, 60]]; assert.deepEqual(M.quietLoop(beats, bars, spans, 61.2, 4), null); const l = M.quietLoop(beats, bars, spans, 66.2, 4); assert.ok(l.start >= 60 && l.end <= 66.2); assert.equal(M.quietLoop(beats, bars, null, 66, 4), null)
  const e = M.quietEntry(bars, [[20, 50]], 16, 8); assert.equal(e.t, 12); assert.equal(e.sung, 0); assert.deepEqual(M.quietEntry(bars, null, 16, 8), { t: 16, sung: null }); assert.equal(M.quietEntry(bars, [[0, 199]], 16, 8).t, 16)
})
test('the plan says what will happen, and what isn’t known', () => {
  const song = (o = {}) => ({ song: { d: 2e5, bpm: 120, key: 9, mode: 0, code: '8A' }, beats, bars, parts: [{ start: 0, end: 150, name: 'Verse' }, { start: 150, end: 200, name: 'Outro' }], sections: [], cues: [], entry: null, vocals: null, ...o }), p = M.planMix(song({ vocals: [[10, 140]] }), song({ vocals: [[4, 60]], song: { d: 2e5, bpm: 120, key: 9, mode: 0, code: '8A' } }), { now: 20 })
  assert.equal(p.out, 150); assert.equal(p.rate, 1); assert.equal(p.shift, 0); assert.equal(p.seconds, 8); assert.equal(p.loopSung, 0); assert.equal(p.clash, false); assert.ok(p.entry >= 60 || p.sung > 0); const q = M.planMix(song(), song()); assert.equal(q.clash, null); assert.equal(q.sung, null)
})
test('effects wait for the beat', () => { assert.ok(Math.abs(M.untilBeat(7.25, 120) - 0.375) < 1e-9); assert.ok(Math.abs(M.untilBeat(7.25, 120, 4, 3) - 0.375) < 1e-9); assert.ok(Math.abs(M.untilBeat(6.25, 120, 4, 2) - 0.875) < 1e-9); assert.ok(M.untilBeat(6.99, 120) > 0.5); assert.equal(M.untilBeat(null, 120), 0) })
test('set history: sets, times, track list and cue sheet', () => {
  const h = [{ n: 'A', a: 'x', at: 0, d: 2e5 }, { n: 'B "2"', a: 'y', at: 183400, d: 2e5, mix: { style: 'echo', beats: 16 } }, { n: 'C', a: 'z', at: 2e7, d: 1e5 }], s = M.toSets(h); assert.equal(s.length, 2); assert.equal(M.trackList(s[0]), '00:00 x – A\n03:03 y – B "2" (Echo out, 16 beats)'); const c = M.cueSheet(s[0], 'Set'); assert.match(c, /TRACK 02 AUDIO\n {4}TITLE "B '2'"\n {4}PERFORMER "y"\n {4}INDEX 01 03:03:30/); assert.equal(M.stamp(3661000), '1:01:01')
})
test('beat clock: 24 even ticks a beat, none twice, start on the one', () => {
  let sent = null, started = false, all = [], start = null; for (let ms = 0; ms < 4000; ms += 37) { const at = 2.3 + ms / 500, r = C.clockTicks({ at, bpm: 120, sent, started, inBar: Math.floor(at) % 4 }); sent = r.sent; if (r.start !== null) { start = ms / 1000 + r.start; started = true } all.push(...r.ticks.map(t => ms / 1000 + t)) }
  const gaps = all.slice(1).map((t, i) => t - all[i]); assert.ok(all.length > 190 && all.length < 200); assert.ok(gaps.slice(1).every(g => Math.abs(g - 0.5 / 24) < 1e-6)); assert.ok(Math.abs(start - (4 - 2.3) * 0.5) < 1e-6); assert.deepEqual(C.clockTicks({ at: null, bpm: 120 }).ticks, [])
  const jump = C.clockTicks({ at: 90, bpm: 120, sent: 50 }); assert.ok(jump.ticks.length <= 8)
})
test('reading a clock', () => { const r = C.clockReader(); for (let i = 0; i < 60; i++) r.tick(i * 60000 / 128 / 24 + (i % 2) * 0.8); assert.ok(Math.abs(r.bpm() - 128) < 1.5); r.tick(9e6); assert.equal(r.bpm(), null); const bad = C.clockReader(); for (let i = 0, t = 0; i < 60; i++) bad.tick(t += i % 3 ? 5 : 60); assert.equal(bad.bpm(), null) })
test('controller profiles', () => { const t = C.exportProfile('Mine', { 'cc:0:7': 'fader', 'note:1:36': 'd1.play' }, 'Pad X'), p = C.importProfile(t, ['fader']); assert.deepEqual(p, { name: 'Mine', device: 'Pad X', map: { 'cc:0:7': 'fader' }, left: 1 }); assert.throws(() => C.importProfile('{}', []), /isn’t a controller/); assert.throws(() => C.importProfile('x', []), /can’t be read/); assert.throws(() => C.importProfile(C.exportProfile('a', { evil: 'fader' }), ['fader']), /None/); assert.equal(C.profileFor({ a: { device: 'Pad X' }, b: { device: null } }, ['Pad X']), 'a'); assert.equal(C.profileFor({ b: {} }, ['Pad X']), null) })
test('a drawn energy curve is followed', () => { const c = drawnCurve([[0, 0.2], [0.5, 0.9], [1, 0.3]]); assert.equal(c(0), 0.2); assert.ok(Math.abs(c(0.25) - 0.55) < 1e-9); assert.ok(Math.abs(c(1) - 0.3) < 1e-9); const pool = Array.from({ length: 80 }, (_, i) => ({ i, key: 0, mode: 1, bpm: 120, energy: (i % 20) / 20, artists: [i] })), s = smartShuffle(pool, { length: 21, curve: [[0, 0.2], [0.5, 0.9], [1, 0.3]], chance: 0, artistGap: 0, weights: { energy: 1 } }).songs.map(x => x.energy); assert.ok(s[10] > 0.75 && s[20] < 0.5, s.join()) })
