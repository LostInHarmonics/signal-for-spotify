import test from 'node:test'
import assert from 'node:assert/strict'
import * as C from '../src/core/chords.mjs'
import * as S from '../src/core/sound.mjs'
import { rng } from '../src/core/rng.mjs'
/** A made-up song: `list` of [root, minor], each `hold` beats, starting `lead` beats in, with noise in every note and a drum on each beat. */
function tune(list, { hold = 4, lead = 0, bpm = 120, rounds = 8, noise = 0.25, key = 0, mode = 1, seed = 4, wrongBars = 0, accents = true } = {}) {
  const r = rng(seed), beat = 60 / bpm, n = lead + list.length * hold * rounds, beats = [], segments = [], bars = []
  for (let b = 0; b < n; b++) { const t = b * beat, k = b < lead ? null : list[Math.floor((b - lead) / hold) % list.length], one = (b - lead + 400) % 4 === 0; beats.push({ start: t, duration: beat }); if ((b - lead - wrongBars + 400) % 4 === 0) bars.push({ start: t, duration: beat * 4 })
    for (let h = 0; h < 2; h++) { const p = Array.from({ length: 12 }, () => r() * noise); if (k) { p[k[0]] = 1; p[(k[0] + (k[1] ? 3 : 4)) % 12] = 0.6 + r() * 0.3; p[(k[0] + 7) % 12] = 0.7 + r() * 0.3 } segments.push({ start: t + h * beat / 2, duration: beat / 2, loudness_start: -30, loudness_max: accents && one && !h ? -5 : -9, loudness_max_time: 0, timbre: Array.from({ length: 12 }, (_, i) => (one && !h ? 20 : 0) + (r() - 0.5) * 20 + (k ? k[0] : 0)), pitches: p }) } }
  return { track: { key, mode, time_signature: 4, loudness: -8, duration: n * beat }, beats, bars, segments, sections: [] }
}
const POP = [[0, false], [7, false], [9, true], [5, false]]
test('chords are found through noise, at the right times', () => { const c = C.chords(tune(POP)); assert.deepEqual(c.slice(0, 4).map(C.chordName), ['C', 'G', 'Am', 'F']); assert.equal(c.length, 32); assert.ok(Math.abs(c[1].start - 2) < 1e-9 && Math.abs(c[1].end - 4) < 1e-9); assert.ok(c.every(x => x.sure > 0.6)); assert.equal(C.chordAt(c, 2.5), 1); assert.equal(C.chordAt(c, 9999), -1) })
test('a single odd beat does not become a chord', () => { const a = tune([[0, false]], { hold: 8 }); for (const s of a.segments.slice(20, 22)) { s.pitches = Array(12).fill(0); s.pitches[1] = s.pitches[5] = s.pitches[8] = 0.6 } assert.deepEqual([...new Set(C.chords(a).map(C.chordName))], ['C']) })
test('no notes means no chord', () => { const a = tune(POP); for (const s of a.segments) s.pitches = Array(12).fill(0.5); assert.deepEqual(C.chords(a), []); assert.deepEqual(C.chords({ beats: [], segments: [] }), []) })
test('places in the key, and the pattern that repeats', () => { assert.deepEqual(POP.map(([root, minor]) => C.roman({ root, minor }, 0, 1)), ['I', 'V', 'vi', 'IV']); assert.deepEqual([[9, true], [5, false], [0, false], [7, false]].map(([root, minor]) => C.roman({ root, minor }, 9, 0)), ['i', 'VI', 'III', 'VII']); assert.equal(C.roman({ root: 1, minor: false }, 0, 1), '♭II'); const p = C.progression(C.chords(tune(POP))); assert.deepEqual(p.chords, ['C', 'G', 'Am', 'F']); assert.ok(p.times >= 6); assert.equal(C.progression([]), null) })
test('the one is found, also when Spotify’s bars are off', () => {
  for (const lead of [0, 1, 2, 3]) { const d = C.downbeats(tune(POP, { lead })); assert.equal(d.phase, lead); assert.ok(d.sure > 0.3); assert.equal(d.agrees, true) } const w = C.downbeats(tune(POP, { lead: 1, wrongBars: 2 })); assert.equal(w.phase, 1); assert.equal(w.agrees, false); assert.ok(Math.abs(w.bars[0] - 0.5) < 1e-9)
  const flat = tune([[0, false]], { accents: false }); for (const s of flat.segments) s.timbre = Array(12).fill(1); flat.bars = []; assert.ok(C.downbeats(flat).sure < 0.15); assert.equal(C.downbeats({ beats: [], segments: [] }), null)
})
test('sections are described on their own, and a section finds its own kind', () => {
  const a = tune(POP, { rounds: 6 }), b = tune([[3, true], [8, false]], { rounds: 12, seed: 8, bpm: 120 }), at = a.track.duration; for (const s of b.segments) { s.start += at; s.timbre = s.timbre.map((x, i) => x + 45 * Math.sin(i)); s.loudness_max -= 8 }
  const whole = { track: { ...a.track, duration: at * 2 }, segments: [...a.segments, ...b.segments], beats: [...a.beats, ...b.beats.map(x => ({ ...x, start: x.start + at }))], bars: [], sections: [{ start: 0, duration: at - 5 }, { start: at - 5, duration: 5 }, { start: at, duration: at }] }
  const p = S.describeSections(whole); assert.deepEqual(p.map(x => [x.from, x.to]), [[0, at], [at, at * 2]]); assert.ok(p[0].d.loud > p[1].d.loud + 5)
  const make = (base, k) => { const c = structuredClone(base), r = rng(k); for (const s of c.segments) s.timbre = s.timbre.map(x => x + (r() - 0.5) * 8); return S.describe(c) }, map = new S.SoundMap([...Array.from({ length: 20 }, (_, i) => ['a' + i, make(a, i)]), ...Array.from({ length: 20 }, (_, i) => ['b' + i, make(S.clip(whole, at, at * 2), i + 50)])]), near = map.nearTo(p[1].d, { limit: 10 }); assert.ok(near.every(x => x.id[0] === 'b')); assert.ok(map.nearTo(p[0].d, { limit: 10 }).every(x => x.id[0] === 'a')); assert.ok(near[0].score > 0.5 && near[0].score <= 1)
})
