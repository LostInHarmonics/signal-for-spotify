// The thinking behind the EQ and device pages, kept apart from the page so it can be tested. install.sh copies it into app.js and signal-lab.js.
// `audio` is what the helper is told: { enabled, preamp, bands, crossfeed, pitch, bypass } plus notes for the page: auto, held, preset, full.
export const LIMITS = { bands: 12, gain: 18, preampLow: -24, preampHigh: 6, qLow: 0.1, qHigh: 12, low: 20, high: 20000 }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const round = (v, step) => Math.round(v / step) * step
export const TYPES = ['peak', 'lowshelf', 'highshelf']
export const DEFAULT_Q = { peak: 1, lowshelf: 0.71, highshelf: 0.71 }

const db = (B, D, f, fs) => { const p = 2 * Math.PI * f / fs, m = q => { const re = q[0] + q[1] * Math.cos(p) + q[2] * Math.cos(2 * p), im = q[1] * Math.sin(p) + q[2] * Math.sin(2 * p); return re * re + im * im }; return 10 * Math.log10(Math.max(1e-30, m(B) / m(D))) }
/** Same filter shapes as the helper (Audio EQ Cookbook). Gain of one band at one frequency, in dB. */
export function gainAt(b, f, fs = 48000) {
  const w = 2 * Math.PI * clamp(b.freq, 10, fs * 0.49) / fs, c = Math.cos(w), al = Math.sin(w) / (2 * Math.max(b.q, 0.1)), A = 10 ** (b.gain / 40), s = 2 * Math.sqrt(A) * al
  const [B, D] = b.type === 'lowshelf' ? [[A * (A + 1 - (A - 1) * c + s), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - s)], [A + 1 + (A - 1) * c + s, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - s]]
    : b.type === 'highshelf' ? [[A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s)], [A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s]]
    : b.type === 'lowpass' ? [[(1 - c) / 2, 1 - c, (1 - c) / 2], [1 + al, -2 * c, 1 - al]] : [[1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]]
  return db(B, D, f, fs)
}
export const bandsAt = (bands, f, fs) => bands.reduce((s, b) => b.on ? s + gainAt(b, f, fs) : s, 0)

const CROSS = { type: 'lowpass', freq: 700, gain: 0, q: 0.5 }
/** Crossfeed: what it adds when both ears get the same sound (the most it can), and on average when they don't. */
const crossAt = (amount, f, fs, worst) => { const g = 0.5 * amount; if (!(g > 0)) return 0; const h = g * 10 ** (gainAt(CROSS, f, fs) / 20), n = 1 / (1 + g * 0.6); return 20 * Math.log10((worst ? 1 + h : Math.sqrt(1 + h * h + h)) * n) }

/** The most any frequency is raised, preamp included, and where. */
export function maxBoost(a, fs = 48000) {
  let best = { db: -Infinity, hz: 20 }
  for (let i = 0; i <= 960; i++) { const f = 20 * 1000 ** (i / 960); if (f > fs * 0.49) break; const v = (a.preamp ?? 0) + bandsAt(a.bands ?? [], f, fs) + crossAt(a.crossfeed ?? 0, f, fs, true); if (v > best.db) best = { db: v, hz: f } }
  return best
}
/** The highest preamp, never above 0, that keeps every frequency at or below 0 dB. */
export function safePreamp(a, fs = 48000) { const m = maxBoost({ ...a, preamp: 0 }, fs).db; return m <= 1e-4 ? 0 : Math.max(LIMITS.preampLow, -Math.ceil(m * 10 - 1e-3) / 10) }

const shelfK = fs => { const K = Math.tan(Math.PI * 1681.974450955533 / fs), Q = 0.7071752369554196, V = 10 ** (3.999843853973347 / 20), W = V ** 0.4996667741545416, a = 1 + K / Q + K * K; return [[(V + W * K / Q + K * K) / a, 2 * (K * K - V) / a, (V - W * K / Q + K * K) / a], [1, 2 * (K * K - 1) / a, (1 - K / Q + K * K) / a]] }
/** How much louder or quieter these settings make typical music: average gain over the range, with equal energy per octave and the ear weighting of BS.1770. */
export function loudnessChange(a, fs = 48000) {
  const [B, D] = shelfK(fs); let sum = 0, all = 0
  for (let i = 0; i <= 120; i++) { const f = 40 * 400 ** (i / 120), w = 10 ** (db(B, D, f, fs) / 10); all += w; sum += w * 10 ** ((bandsAt(a.bands ?? [], f, fs) + crossAt(a.crossfeed ?? 0, f, fs, false)) / 10) }
  return (a.preamp ?? 0) + 10 * Math.log10(sum / all)
}

/** Applies the automatic preamp, less whatever is being held back. */
export const settle = (a, fs) => a.auto ? { ...a, preamp: clamp(safePreamp(a, fs) - (a.held ?? 0), LIMITS.preampLow, 0) } : a
/** Lowers `next` until it is no louder than what was playing. `held` remembers by how much, so the page can offer the full level. */
export function holdLevel(next, before, fs) {
  const up = loudnessChange(next, fs) - (before.enabled ? loudnessChange(before, fs) : 0)
  if (!(up > 0.1)) return { ...next, held: 0 }
  const held = Math.min(Math.ceil(up * 10) / 10, (next.preamp ?? 0) - LIMITS.preampLow)
  return { ...next, held, preamp: Math.round(((next.preamp ?? 0) - held) * 10) / 10 }
}
export const release = a => ({ ...a, preamp: Math.round(((a.preamp ?? 0) + (a.held ?? 0)) * 10) / 10, held: 0, full: true })

export const cleanBand = b => ({ type: TYPES.includes(b.type) ? b.type : 'peak', freq: Math.round(clamp(+b.freq || 1000, LIMITS.low, LIMITS.high) * 10) / 10, gain: Math.round(clamp(+b.gain || 0, -LIMITS.gain, LIMITS.gain) * 100) / 100, q: Math.round(clamp(+b.q || 1, LIMITS.qLow, LIMITS.qHigh) * 1000) / 1000, on: b.on !== false })
/** Loads a preset. If it boosts anything, the automatic preamp comes on; it never comes out louder than what was playing. */
export function loadPreset(audio, preset, fs) {
  const bands = (preset.bands ?? []).slice(0, LIMITS.bands).map(cleanBand), raw = { ...audio, bands, preset: preset.name ?? null, held: 0, full: false, bypass: false }, boosts = maxBoost({ ...raw, preamp: 0 }, fs).db > 0.05
  const next = settle({ ...raw, auto: boosts, preamp: boosts ? 0 : clamp(Math.min(0, +preset.preamp || 0), LIMITS.preampLow, 0) }, fs)
  return holdLevel(next, audio, fs)
}

// ---------- device profiles
const KEEP = ['preamp', 'bands', 'crossfeed', 'auto', 'preset', 'full']
export const FLAT = { preamp: 0, bands: [], crossfeed: 0, auto: true, preset: null, full: false }
const part = a => { const o = Object.fromEntries(KEEP.map(k => [k, a[k] ?? FLAT[k]])); return a.held ? { ...o, preamp: Math.round((a.preamp + a.held) * 10) / 10 } : o }
/** Saves the current sound settings under the device they belong to. */
export const remember = (profiles, dev, audio) => dev?.uid ? { ...profiles, [dev.uid]: { name: dev.name, transport: dev.transport, audio: part(audio) } } : profiles
/**
 * The output changed. state: { audio, profiles, device (last uid), perDevice }. A device seen before gets its own settings back; a new one starts flat,
 * because a correction made for one pair of headphones is wrong for anything else. The very first device adopts the settings already in use.
 */
export function switchDevice(state, dev, fs = dev?.fs || 48000) {
  const { audio, profiles, device, perDevice } = state
  if (!dev?.uid || dev.uid === device) return { ...state, changed: false }
  if (!perDevice) return { ...state, device: dev.uid, changed: false }
  if (device == null && !profiles[dev.uid]) return { ...state, device: dev.uid, profiles: remember(profiles, dev, audio), changed: false }
  const saved = profiles[dev.uid]?.audio, base = settle({ ...audio, ...FLAT, ...saved, held: 0, bypass: false }, fs), next = saved?.full ? { ...base, held: 0 } : holdLevel(base, audio, fs)
  return { ...state, audio: next, device: dev.uid, profiles: saved ? profiles : remember(profiles, dev, next), changed: true, isNew: !saved }
}

// ---------- reading and writing EQ files
const EQ_TYPES = { PK: 'peak', PEQ: 'peak', MODAL: 'peak', LS: 'lowshelf', LSC: 'lowshelf', LSQ: 'lowshelf', HS: 'highshelf', HSC: 'highshelf', HSQ: 'highshelf' }
const number = s => s == null ? NaN : parseFloat(String(s).replace(/(\d),(?=\d{1,2}(\D|$))/, '$1.').replace(/,/g, ''))
/** Reads the "ParametricEQ.txt" files that AutoEq and Equalizer APO use. Says what it left out instead of dropping it silently. */
export function parseEqText(text, name = 'Imported') {
  const bands = [], notes = [], skipped = []
  let preamp = null, clipped = 0, extra = 0
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    if (!line) continue
    if (/^GraphicEQ\s*:/i.test(line)) throw Error('This is a graphic EQ file. Choose the parametric one ("ParametricEQ.txt") instead.')
    let m = /^Preamp\s*:\s*([+-]?[\d.,]+)\s*dB/i.exec(line)
    if (m) { preamp = number(m[1]); continue }
    m = /^Filter\s*\d*\s*:\s*(ON|OFF)\s+([A-Z]+)\b(.*)$/i.exec(line)
    if (!m) continue
    const type = EQ_TYPES[m[2].toUpperCase()], get = k => number(new RegExp(`\\b${k}\\s+([+-]?[\\d.,]+)`, 'i').exec(m[3])?.[1]), freq = get('Fc'), gain = get('Gain'), q = get('Q')
    if (/^NONE$/i.test(m[2])) continue
    if (!type || !Number.isFinite(freq) || !Number.isFinite(gain)) { skipped.push(m[2].toUpperCase()); continue }
    if (bands.length >= LIMITS.bands) { extra++; continue }
    if (Math.abs(gain) > LIMITS.gain) clipped++
    bands.push(cleanBand({ type, freq, gain, q: Number.isFinite(q) ? q : DEFAULT_Q[type], on: /^on$/i.test(m[1]) }))
  }
  if (!bands.length) throw Error(skipped.length ? `None of the filters in this file can be used (${[...new Set(skipped)].join(', ')}).` : 'No EQ filters were found. Paste the whole text of a ParametricEQ.txt file.')
  if (skipped.length) notes.push(`${skipped.length} ${skipped.length === 1 ? 'filter' : 'filters'} of a kind this EQ doesn’t have (${[...new Set(skipped)].join(', ')}) left out`)
  if (extra) notes.push(`${extra} more than the ${LIMITS.bands} bands available, left out`)
  if (clipped) notes.push(`${clipped} limited to ±${LIMITS.gain} dB`)
  return { preset: { name, preamp: preamp === null ? 0 : clamp(preamp, LIMITS.preampLow, 0), bands }, notes }
}
export const uniqueName = (name, taken) => { const base = String(name).trim().slice(0, 60) || 'Preset'; if (!taken.includes(base)) return base; for (let i = 2; ; i++) if (!taken.includes(`${base} ${i}`)) return `${base} ${i}` }
export const exportPresets = list => JSON.stringify({ kind: 'signal-eq', version: 1, presets: list.map(p => ({ name: p.name, preamp: p.preamp, bands: p.bands.map(cleanBand) })) }, null, 2)
/** Takes either this app's own export or an AutoEq / Equalizer APO file. Never replaces a preset that is already there. */
export function importPresets(text, taken = [], name) {
  const t = String(text).trim()
  if (!t.startsWith('{')) { const r = parseEqText(t, name ?? 'Imported'); return { presets: [{ ...r.preset, name: uniqueName(r.preset.name, taken) }], notes: r.notes } }
  let j; try { j = JSON.parse(t) } catch { throw Error('This text is damaged: it starts like an export but can’t be read.') }
  if (j.kind !== 'signal-eq' || !Array.isArray(j.presets)) throw Error('This isn’t an EQ export from Lab.')
  if (j.version > 1) throw Error('This export was made by a newer version of Lab.')
  const names = [...taken], out = []
  for (const p of j.presets) { if (!Array.isArray(p?.bands)) continue; const n = uniqueName(p.name ?? 'Imported', names); names.push(n); out.push({ name: n, preamp: clamp(+p.preamp || 0, LIMITS.preampLow, 0), bands: p.bands.slice(0, LIMITS.bands).map(cleanBand) }) }
  if (!out.length) throw Error('There are no presets in this export.')
  return { presets: out, notes: [] }
}

// ---------- reading the graphs
const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
/** Nearest note with A4 = 440 Hz, and how far off in cents. */
export function noteOf(hz) { if (!(hz > 0)) return null; const n = 69 + 12 * Math.log2(hz / 440), k = Math.round(n); return { name: NOTES[((k % 12) + 12) % 12] + (Math.floor(k / 12) - 1), cents: Math.round((n - k) * 100) } }
export const hertz = f => f == null ? '–' : f >= 10000 ? `${(f / 1000).toFixed(1)} kHz` : f >= 1000 ? `${(f / 1000).toFixed(2)} kHz` : f >= 100 ? `${Math.round(f)} Hz` : `${f.toFixed(1)} Hz`
/** Highest values so far. Each one stays for `hold` ms, then drops by `fall` dB a second. hold = Infinity never drops. */
export function holdPeaks(state, levels, now, { hold = 1000, fall = 20 } = {}) {
  if (!state || state.v.length !== levels.length) return { v: Float32Array.from(levels), t: new Float64Array(levels.length).fill(now), now }
  const dt = Math.max(0, now - state.now) / 1000
  for (let i = 0; i < levels.length; i++) { if (levels[i] >= state.v[i]) { state.v[i] = levels[i]; state.t[i] = now } else if (now - state.t[i] > hold) state.v[i] = Math.max(levels[i], state.v[i] - fall * dt) }
  state.now = now; return state
}
// ---------- status of the sound helper
const PITCH_STEPS = { find: 'macOS doesn’t have it', open: 'macOS couldn’t open it', format: 'it refused this sample rate', buffer: 'it refused the buffer size', connect: 'it couldn’t be connected', start: 'it couldn’t start' }
const code = n => n ? ` (macOS error ${n})` : ''
/** One sentence about why pitch can’t be used, or null when it can or nobody knows yet. */
export function pitchProblem(health) {
  const p = health?.pitch; if (!p || p.ready == null) return null
  if (!p.ready) return `Pitch isn’t available: ${PITCH_STEPS[p.step] ?? 'macOS’s pitch unit failed'}${code(p.code)}. Everything else works as usual.`
  return p.missed ? `The pitch unit failed ${p.missed} ${p.missed === 1 ? 'time' : 'times'} while playing${code(p.last)}. Those moments were heard at their original pitch.` : null
}
/**
 * What the Status page shows: [title, [name, value, state, explanation]...]. state is ok, bad, idle (not needed now) or unknown.
 * Only says ok for something the helper reported as working. link: on, connecting, off. data: its last message. health: its last health report.
 */
export function audioStatus({ link, helper, data, health, audio, dev }) {
  const on = link === 'on', h = on ? health : null, f = h?.formats ?? {}, s = h?.steps ?? {}, p = h?.pitch ?? {}, khz = v => v > 0 ? `${+(v / 1000).toFixed(3)} kHz` : 'Not known yet', bands = audio.bands.filter(b => b.on && b.gain).length
  const old = on && helper < 4, unknown = old ? 'Needs a newer Signal Audio' : on ? 'Not known yet' : 'Not connected'
  const step = (name, k, help) => !h ? [name, unknown, 'unknown', help] : !(k in s) ? [name, 'Not in use', 'idle', help] : s[k] ? [name, `Failed${code(s[k])}`, 'bad', help] : [name, 'Working', 'ok', help]
  const failed = Object.values(s).some(Boolean), missed = p.ready && p.missed > 0, running = !!h?.running, wants = !!audio.enabled
  return [
    ['Components', [
      ['Signal Audio', on ? `Connected, version ${helper}` : link === 'connecting' ? 'Connecting' : 'Not running', on ? old ? 'bad' : 'ok' : 'bad', old ? 'Run audio-helper/install.sh to update it' : 'The small app that listens to Spotify’s sound'],
      step('Listening to Spotify', 'tap', 'macOS’s audio tap. A failure here usually means macOS hasn’t allowed Signal Audio to capture sound'),
      step('Output path', 'device', 'The private audio device Signal Audio plays and measures through'), step('Sound callback', 'callback', 'The code macOS calls for every piece of sound'), step('Audio clock', 'start', 'Whether the device could be started'),
      !h || p.ready == null ? ['Pitch unit', unknown, 'unknown', 'Apple’s NewTimePitch audio unit'] : !p.ready ? ['Pitch unit', `Not available: ${PITCH_STEPS[p.step] ?? 'failed'}${code(p.code)}`, 'bad', 'Apple’s NewTimePitch audio unit. Everything else works without it'] : missed ? ['Pitch unit', `Failed ${p.missed}× while playing${code(p.last)}`, 'bad', 'Those moments were heard at their original pitch'] : ['Pitch unit', p.active ? 'In use' : 'Ready', 'ok', 'Apple’s NewTimePitch audio unit'],
    ]],
    ['Sample rate', [
      ['Output device', dev?.name ? `${dev.name}, ${khz(dev.fs)}` : on ? 'None' : unknown, dev?.name ? 'ok' : 'unknown', 'The rate your output runs at'],
      ['Spotify’s sound', h ? f.tap ? `${khz(f.tap)}, ${f.channels} ${f.channels === 1 ? 'channel' : 'channels'}` : 'Not in use' : unknown, h ? f.tap ? 'ok' : 'idle' : 'unknown', 'The rate macOS hands Spotify’s sound over at. Spotify’s files are usually 44.1 kHz'],
      ['Working rate', h ? f.work ? khz(f.work) : 'Not in use' : unknown, h ? f.work ? 'ok' : 'idle' : 'unknown', 'The rate the graphs, equalizer and pitch run at'],
      ['Portion', h ? f.frames && f.work ? `${f.frames} samples, ${(f.frames / f.work * 1000).toFixed(0)} ms` : 'Not in use' : unknown, h ? f.frames ? 'ok' : 'idle' : 'unknown', 'How much sound is handled at a time'],
      ['macOS', h?.os ?? unknown, h ? 'ok' : 'unknown', 'The version Signal Audio runs on'],
    ]],
    ['Processing', [
      ['State', !on ? unknown : data?.status ?? 'Starting', !on ? 'unknown' : failed ? 'bad' : running ? 'ok' : 'idle', 'What Signal Audio says it is doing'],
      ['Spotify heard', !h ? unknown : h.heard ? 'Yes' : 'Not yet', !h ? 'unknown' : h.heard ? 'ok' : 'idle', 'Processing starts only after real sound has come through, so a missing permission can’t mute Spotify'],
      ['Your sound is changed', !on ? unknown : !wants ? 'No, listening only' : audio.bypass ? 'No, comparing with the original' : data?.on && running ? 'Yes' : 'Not at the moment', !on ? 'unknown' : wants && data?.on && running && !audio.bypass ? 'ok' : 'idle', 'Whether EQ, crossfeed and pitch are applied right now'],
      ['EQ and preamp', `${bands ? `${bands} ${bands === 1 ? 'band' : 'bands'}` : 'Flat'}, ${audio.preamp ? `${audio.preamp > 0 ? '+' : ''}${audio.preamp.toFixed(1)} dB` : 'no preamp'}`, wants ? 'ok' : 'idle', 'Set on the Equalizer and Effects pages'],
      ['Crossfeed and pitch', `${audio.crossfeed ? `${Math.round(audio.crossfeed * 100)}%` : 'Off'}, ${audio.pitch ? `${audio.pitch > 0 ? '+' : ''}${audio.pitch.toFixed(1)} semitones` : 'original pitch'}`, wants && audio.pitch && p.ready === false ? 'bad' : wants ? 'ok' : 'idle', 'Set on the Equalizer and Effects pages'],
      ['Samples cut at full scale', data?.gain?.cut == null ? on ? 'None counted' : unknown : String(data.gain.cut), data?.gain?.cut ? 'bad' : on ? 'ok' : 'unknown', 'Counted since processing last started. More than a few means the preamp is too high'],
    ]],
  ]
}
/** The same as text, for a bug report. Holds no names: the output device is left out. */
export const statusText = groups => groups.map(([t, rows]) => `${t}\n${rows.map(([n, v, s]) => `  ${n}: ${n === 'Output device' ? v.replace(/^.*, (?=[\d.]+ kHz$|Not known)/, '') : v}${s === 'bad' ? '  <-- problem' : ''}`).join('\n')}`).join('\n\n')


// ---- slower playback
/** What an update from Spotify means for the seconds still waiting to be heard: 'none', 'next' (the song ended by itself, keep them) or 'jump' (the listener went somewhere else, drop them). Times in ms. */
export function moveKind({ sameSong, expected, actual, duration }) {
  if (!sameSong) return duration > 0 && expected >= duration - 13000 ? 'next' : 'jump'      // crossfade can start the next song up to 12 s early
  if (Math.abs(actual - expected) < 1500) return 'none'
  return duration > 0 && expected >= duration - 2500 && actual < 3000 ? 'next' : 'jump'      // repeat one
}
/** Whether a change of place is Signal's own move, which Spotify can take seconds to make. `target`: where it was sent, `since`: how long ago (ms). */
export const ownMove = ({ sameSong, since, target, actual }) => sameSong && (since < 1500 || (since < 9000 && actual > target - 500 && actual < target + since + 500))
/** Whether Spotify can go back this many seconds without leaving the song or landing in a crossfade. */
export const canGoBack = (position, back, faded) => position / 1000 >= back + 1.5 + (faded ? 13 : 0)
/** Where the listener is: `clock` is the last known place, moving at the chosen speed. */
export const heardAt = (clock, now, duration = Infinity) => Math.min(Math.max(0, clock.pos + (clock.paused ? 0 : (now - clock.at) * clock.rate)), duration)

// ---- studio: stems, tape, reverb, graphic EQ
export const STUDIO = { on: false, bypass: false, roomMix: 1, stems: false, vocals: 1, drums: 1, bass: 1, other: 1, tape: 0, wow: 0, flutter: 0, width: 1, mid: [0, 0, 0], side: [0, 0, 0], graphic: false, bands: Array(31).fill(0), reverb: 0, decay: 2.5, room: 0.6, damp: 0.4, pre: 20, reverse: 0, reverseTime: 0.8, room2: false }
/** The middle of each graphic EQ band, as printed on real ones. */
export const THIRDS = ['20', '25', '31', '40', '50', '63', '80', '100', '125', '160', '200', '250', '315', '400', '500', '630', '800', '1k', '1.25k', '1.6k', '2k', '2.5k', '3.15k', '4k', '5k', '6.3k', '8k', '10k', '12.5k', '16k', '20k']
/** One-click sounds. `speed` and `keep` belong to the speed control, the rest to the studio. */
export const MOODS = {
  'Slowed + reverb': { speed: 0.84, keep: false, reverb: 0.42, decay: 4.2, room: 0.75, damp: 0.45, pre: 30 },
  'Daycore': { speed: 0.75, keep: false, reverb: 0.2, decay: 2.4, room: 0.55, damp: 0.5, pre: 15 },
  'Empty hall': { speed: 1, reverb: 0.6, decay: 6.5, room: 1, damp: 0.3, pre: 60 },
  'Worn cassette': { speed: 1, tape: 0.45, wow: 0.4, flutter: 0.35, width: 0.8, reverb: 0.06 },
  'Dream sequence': { speed: 0.9, keep: false, reverb: 0.35, decay: 5, room: 0.9, damp: 0.5, pre: 40, reverse: 0.45, reverseTime: 0.8, width: 1.2 },
}
/** What a mood changes and what it leaves alone: tone, stems and room correction stay yours. */
export function applyMood(studio, mood) { const { speed = 1, keep = null, ...m } = mood, fx = ['tape', 'wow', 'flutter', 'width', 'reverb', 'decay', 'room', 'damp', 'pre', 'reverse', 'reverseTime']; return { studio: { ...studio, ...Object.fromEntries(fx.map(k => [k, STUDIO[k]])), ...m, on: true, bypass: false }, speed, keep } }
/** Settings kept for this song, else for one of its artists, else null. */
export function recallFor(store, uri, artists) { if (store[uri]) return { by: 'song', key: uri, ...store[uri] }; for (const a of artists) if (store[a]) return { by: 'artist', key: a, ...store[a] }; return null }
/** Adds one entry and drops the oldest beyond `most`. */
export function rememberFor(store, key, value, most = 500) { const { [key]: _, ...rest } = store, keys = Object.keys(rest); for (const k of keys.slice(0, Math.max(0, keys.length + 1 - most))) delete rest[k]; return { ...rest, [key]: value } }
/** The headphone list of AutoEq: [{ name, by, path }]. */
export function parseHeadphones(text) { const out = []; for (const m of text.matchAll(/^- \[(.+?)\]\(\.\/(.+)\) by (.+)$/gm)) out.push({ name: m[1], path: m[2], by: m[3] }); return out }
export function findHeadphones(list, query, most = 12) { const words = query.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return []; return list.filter(x => { const n = x.name.toLowerCase(); return words.every(w => n.includes(w)) }).sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, most) }

// ---------- the last stage (audio-helper/master.swift)
export const MASTER = { on: false, bypass: false, comp: { on: false, threshold: -18, ratio: 2, attack: 15, release: 150, knee: 6, makeup: 0 }, multi: false, bands: Array.from({ length: 4 }, () => ({ threshold: -24, ratio: 2, gain: 0 })), splits: [120, 1000, 6000],
  dyn: [[90, 1, -24, -4], [350, 1.2, -28, -4], [3200, 1.4, -34, -5], [7500, 2, -40, -6]].map(([freq, q, threshold, range]) => ({ on: false, freq, q, threshold, range, attack: 5, release: 120 })), limit: { on: true, ceiling: -1, release: 120 }, binaural: false, angle: 30, room: 0.25, delayL: 0, delayR: 0, trimL: 0, trimR: 0, mono: false, freeze: 0 }
/** Saved settings may be older or damaged: whatever is missing comes from MASTER. */
export const cleanMaster = m => ({ ...structuredClone(MASTER), ...m, comp: { ...MASTER.comp, ...m?.comp }, limit: { ...MASTER.limit, ...m?.limit }, bands: MASTER.bands.map((b, i) => ({ ...b, ...m?.bands?.[i] })), dyn: MASTER.dyn.map((d, i) => ({ ...d, ...m?.dyn?.[i] })), splits: m?.splits?.length === 3 ? m.splits : MASTER.splits, bypass: false, mono: false, freeze: 0 })
/** What the helper gets. Comparing keeps the stage running with nothing in it, so switching never clicks. */
export const masterPayload = m => m.bypass ? { on: m.on, limit: { on: false } } : (({ bypass, ...r }) => r)(m)
export const DYNAMICS = {
  'Night listening': { comp: { on: true, threshold: -32, ratio: 3, attack: 20, release: 300, knee: 12, makeup: 5 }, limit: { on: true, ceiling: -1, release: 200 } },
  'Even out': { multi: true, bands: [{ threshold: -26, ratio: 2, gain: 0 }, { threshold: -28, ratio: 1.6, gain: 0 }, { threshold: -30, ratio: 1.6, gain: 0 }, { threshold: -34, ratio: 2, gain: 0 }] },
  'Tame harshness': { dyn: [{ on: false }, { on: false }, { on: true, freq: 3200, q: 1.4, threshold: -34, range: -5 }, { on: true, freq: 7500, q: 2, threshold: -40, range: -6 }] },
  'Speakers on headphones': { binaural: true, angle: 30, room: 0.3 },
}
/** A preset starts from the resting stage, so two presets never add up; channel settings are about your ears or speakers and stay. */
export const applyDynamics = (m, p) => ({ ...cleanMaster(p), on: true, delayL: m.delayL, delayR: m.delayR, trimL: m.trimL, trimR: m.trimR })
/** Level out for a level in, both dB, before makeup. The same curve as Squeeze in master.swift. */
export function squeeze(level, { threshold, ratio, knee }) { const x = level - threshold, s = 1 - 1 / ratio; return level - (knee > 0 && Math.abs(x) < knee / 2 ? s * (x + knee / 2) ** 2 / (2 * knee) : Math.max(0, x) * s) }
/** Every step from the file to your ears: { id, name, does, on, ms }. Only says what is known. */
export function chain({ source, playing, exact, speed = 1, desk = false, studio = {}, craft = {}, audio = {}, master = {}, live = {}, late = {}, dev, on, match }) {
  const db = v => `${v > 0 ? '+' : ''}${Number(v).toFixed(1)} dB`, fx = [studio.stems && 'song taken apart', studio.graphic && '31-band EQ', studio.room2 && craft.room && 'imported response', studio.tape > 0 && 'tape', (studio.wow > 0 || studio.flutter > 0) && 'wow and flutter', studio.reverb > 0 && 'reverb', studio.reverse > 0 && 'reverse reverb', studio.width !== undefined && studio.width !== 1 && 'width'].filter(Boolean)
  const eq = audio.enabled ? [audio.preamp && `preamp ${db(audio.preamp)}`, audio.bands?.some(b => b.on) && `${audio.bands.filter(b => b.on).length}-band EQ`, audio.crossfeed > 0 && 'crossfeed', audio.pitch && `pitch ${audio.pitch > 0 ? '+' : ''}${audio.pitch}`].filter(Boolean) : []
  const last = master.on && !master.bypass ? [master.dyn?.some(d => d.on) && 'dynamic EQ', master.multi && 'multiband', master.comp?.on && `compressor${live.comp < -0.05 ? ` ${db(live.comp)}` : ''}`, master.freeze > 0 && 'freeze', master.binaural && 'speaker simulation', master.mono && 'mono', (master.delayL || master.delayR) && 'channel delay', live.guarded && `limiter${live.limit < -0.05 ? ` ${db(live.limit)}` : ''}`].filter(Boolean) : []
  return [
    { id: 'file', name: 'Stream', does: source ?? 'Quality not known', on: true, ms: null },
    { id: 'spotify', name: 'Spotify', does: !playing ? 'Not playing' : exact === '16' ? 'Unchanged, 16-bit' : exact === '24' ? 'Unchanged, 24-bit' : exact === 'changed' ? 'Volume, normalization or conversion changed it' : 'Checking…', on: true, warn: playing && exact === 'changed', ms: null },
    { id: 'slow', name: 'Speed', does: speed < 1 ? `${speed.toFixed(2)}×` : 'Normal', on: speed < 1, ms: speed < 1 ? late.slow : 0 },
    { id: 'desk', name: 'Decks', does: desk ? 'Mixing' : 'Off', on: !!desk, ms: 0 },
    { id: 'studio', name: 'Effects', does: studio.on && !studio.bypass ? fx.join(', ') || 'Nothing changed' : 'Off', on: !!(studio.on && !studio.bypass && fx.length), ms: late.studio ?? 0 },
    { id: 'eq', name: 'Equalizer', does: audio.bypass ? 'Comparing with the original' : eq.join(', ') || 'Off', on: !!eq.length && !audio.bypass, ms: 0 },
    { id: 'master', name: 'Dynamics', does: master.on && master.bypass ? 'Comparing with the original' : last.join(', ') || (master.on ? 'Nothing changed' : 'Off'), on: !!last.length, ms: late.master ?? 0 },
    { id: 'out', name: dev?.name ?? 'Output', does: [dev?.fs && `${dev.fs / 1000} kHz`, dev?.transport === 'bluetooth' && 'Bluetooth compresses it again', match === 'matched' && 'matched to the music', !on && 'untouched by Signal'].filter(Boolean).join(', ') || 'Not known', on: true, warn: dev?.transport === 'bluetooth', ms: (late.buffer ?? 0) + (late.device ?? 0) || null },
  ]
}
/** How hard the sound app works, in words. '' when it hasn't said. */
export function workload(l) { if (!l || !(l.buffer > 0) || !(l.load >= 0)) return ''; const p = v => v < 1 ? 'under 1%' : `${Math.round(v)}%`; return `Uses ${p(l.load)} of the time it has.${l.missed ? ` Too late ${l.missed === 1 ? 'once' : l.missed + ' times'} since the sound started.` : ''}` }
/** Why Spotify's output is not bit-exact, from what can be seen. */
export function whyChanged({ volume, normalize, crossfade, automix, eq, fs, rate }) { const hz = rate || 44100; return [volume != null && volume < 0.999 && 'Spotify’s volume is below 100%', normalize && 'volume normalization is on', eq && 'Spotify’s own equalizer is on', (crossfade || automix) && 'crossfade or Automix blends songs together', fs && Math.abs(fs / hz - 1) > 1e-6 && `the output runs at ${fs / 1000} kHz, but this music is ${hz / 1000} kHz`].filter(Boolean) }

/** Puts values into a text like “{song} · {bpm} BPM”. A piece between separators (· | , – - or brackets) that needs an unknown value is left out whole. */
export function fillText(text, values) {
  const parts = String(text ?? '').split(/(\s*[·|•]\s*|\s+[–-]\s+|,\s*)/), out = []; for (let i = 0; i < parts.length; i += 2) { const names = [...parts[i].matchAll(/\{(\w+)\}/g)].map(m => m[1]); if (names.some(n => values[n] === undefined || values[n] === null || values[n] === '')) continue; const s = parts[i].replace(/\{(\w+)\}/g, (_, n) => values[n]); if (!s.trim()) continue; out.push(out.length ? parts[i - 1] + s : s) } return out.join('').trim()
}
