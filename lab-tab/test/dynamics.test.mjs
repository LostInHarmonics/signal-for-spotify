import test from 'node:test'
import assert from 'node:assert/strict'
import { MASTER, cleanMaster, masterPayload, DYNAMICS, applyDynamics, squeeze, chain, whyChanged, fillText } from '../audio-logic.mjs'
test('damaged or older settings are filled in, and momentary things never come back', () => {
  const m = cleanMaster({ on: true, comp: { ratio: 4 }, bands: [{ gain: 3 }], mono: true, freeze: 1, bypass: true, splits: [1] })
  assert.equal(m.comp.ratio, 4); assert.equal(m.comp.knee, 6); assert.equal(m.bands.length, 4); assert.equal(m.bands[0].gain, 3); assert.deepEqual(m.splits, MASTER.splits); assert.deepEqual([m.mono, m.freeze, m.bypass], [false, 0, false]); assert.deepEqual(cleanMaster(undefined), { ...MASTER })
})
test('comparing keeps the stage running with nothing in it', () => { assert.deepEqual(masterPayload({ ...MASTER, on: true, bypass: true, comp: { on: true } }), { on: true, limit: { on: false } }); assert.ok(!('bypass' in masterPayload({ ...MASTER, on: true }))) })
test('presets don’t add up, and keep the channel settings', () => {
  const a = applyDynamics({ ...MASTER, delayR: 2 }, DYNAMICS['Night listening']), b = applyDynamics(a, DYNAMICS['Even out'])
  assert.ok(a.comp.on && a.on); assert.equal(b.comp.on, false); assert.ok(b.multi); assert.equal(b.delayR, 2); for (const p of Object.values(DYNAMICS)) { const m = applyDynamics(MASTER, p); assert.ok(m.limit.on); assert.ok(m.dyn.every(d => d.attack > 0 && Number.isFinite(d.freq))) }
})
test('the drawn compressor curve matches what the sound engine does', () => {
  const c = { threshold: -26, ratio: 4, knee: 0 }; assert.equal(squeeze(-6, c), -21); assert.equal(squeeze(-40, c), -40); const k = { threshold: -20, ratio: 3, knee: 12 }; let last = -61; for (let v = -60; v <= 0; v += 0.25) { const y = squeeze(v, k); assert.ok(y > last - 1e-9 && y <= v + 1e-9); last = y } assert.ok(Math.abs(squeeze(-14, k) - squeeze(-14.0001, k)) < 0.001)
})
test('the chain only says what is known', () => {
  const quiet = chain({ playing: false }); assert.equal(quiet[0].does, 'Quality not known'); assert.equal(quiet[1].does, 'Not playing'); assert.equal(quiet.at(-1).does, 'untouched by Signal'); assert.deepEqual(quiet.map(s => s.on), [true, true, false, false, false, false, false, true])
  const c = chain({ source: 'FLAC 16', playing: true, exact: '16', speed: 0.8, studio: { on: true, reverb: 0.4, width: 1 }, audio: { enabled: true, preamp: -3, bands: [{ on: true }, { on: false }], crossfeed: 0.2, pitch: -2 }, master: { ...MASTER, on: true, comp: { ...MASTER.comp, on: true } }, live: { comp: -4.2, limit: 0, guarded: true }, late: { buffer: 43, device: 10, studio: 0, master: 4, slow: 900 }, dev: { name: 'Phones', fs: 48000, transport: 'bluetooth' }, on: true })
  assert.equal(c[1].does, 'Unchanged, 16-bit'); assert.equal(c[2].does, '0.80×'); assert.equal(c[4].does, 'reverb'); assert.equal(c[5].does, 'preamp -3.0 dB, 1-band EQ, crossfeed, pitch -2'); assert.equal(c[6].does, 'compressor -4.2 dB, limiter'); assert.equal(c.at(-1).ms, 53); assert.ok(c.at(-1).warn); assert.ok(!/untouched/.test(c.at(-1).does))
  assert.equal(chain({ playing: true })[1].does, 'Checking…'); assert.ok(chain({ playing: true, exact: 'changed' })[1].warn)
})
test('reasons for playback that isn’t bit-exact', () => { assert.deepEqual(whyChanged({ volume: 1, normalize: false, fs: 44100 }), []); assert.equal(whyChanged({ volume: 0.5, normalize: true, crossfade: true, fs: 48000 }).length, 4); assert.deepEqual(whyChanged({ volume: 1, fs: 48000, rate: 48000 }), []) })
test('texts for Discord leave out what isn’t known', () => { const v = { song: 'S', artist: 'A, B', bpm: 120, key: null }; assert.equal(fillText('{song} · {key}', v), 'S'); assert.equal(fillText('{key} · {bpm} BPM', v), '120 BPM'); assert.equal(fillText('{artist} – {song}', v), 'A, B – S'); assert.equal(fillText('{plays} plays', v), ''); assert.equal(fillText('Just text', v), 'Just text'); assert.equal(fillText(null, v), '') })
