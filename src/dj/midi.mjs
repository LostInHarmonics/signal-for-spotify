/** DJ controllers. A mapping is { 'cc:0:7': 'fader' }: message, channel and number to the name of a control. Only knobs, faders and buttons are read; nothing is sent to the controller. */
export function parse(data) { const [s, n, v] = data, kind = s >> 4, ch = s & 15; if (kind === 11) return { key: `cc:${ch}:${n}`, value: v / 127, turn: true }; if (kind === 9 || kind === 8) return { key: `note:${ch}:${n}`, value: kind === 9 && v > 0 ? 1 : 0, turn: false }; if (kind === 14) return { key: `bend:${ch}`, value: ((v << 7) + n) / 16383, turn: true }; return null }
/** Learns or acts on one message. Returns the new mapping when something was learned. A control can only have one source, and a source one control. */
export function handle(m, map, waiting, controls) {
  if (!m) return null
  if (waiting) { if (!m.turn && !m.value) return null; return Object.fromEntries([...Object.entries(map).filter(([k, c]) => c !== waiting && k !== m.key), [m.key, waiting]]) }
  const c = controls[map[m.key]]; if (!c) return null
  if (c.set) c.set(c.min + (c.max - c.min) * m.value); else if (m.turn ? m.value > 0.5 && !c.down : m.value) { c.down = m.turn; c.press() } if (c.down && m.value <= 0.5) c.down = false
  if (!m.turn && !m.value) c.release?.(); return null
}
/** What a controller should show: [[bytes]] for every mapped control whose value changed since `told`. Lights are on or off, knobs and motor faders get their position. */
export function feedback(map, controls, told, touched = {}, now = 0) {
  const out = []
  for (const [key, id] of Object.entries(map)) {
    const c = controls[id], [kind, ch, num] = key.split(':'); if (!c || now - (touched[key] ?? -1e9) < 400) continue      // never against the hand that is moving it
    const v = c.lit ? (c.lit() ? 127 : 0) : c.get && kind !== 'note' ? Math.round(Math.max(0, Math.min(1, (c.get() - c.min) / (c.max - c.min))) * 127) : null; if (v === null || told[key] === v) continue
    told[key] = v; out.push(kind === 'cc' ? [0xb0 | +ch, +num, v] : kind === 'note' ? [0x90 | +ch, +num, v] : [0xe0 | +ch, 0, v])
  }
  return out
}
export async function connect(onmessage, onchange, onclock) {
  const a = await navigator.requestMIDIAccess({ sysex: false }), hook = () => { for (const i of a.inputs.values()) i.onmidimessage = e => e.data[0] >= 0xf8 ? onclock?.(e.data[0], e.timeStamp || performance.now(), i.name) : onmessage(parse(e.data)); onchange([...a.inputs.values()].map(i => i.name)) }
  a.onstatechange = hook; hook()
  const stop = () => { a.onstatechange = null; for (const i of a.inputs.values()) i.onmidimessage = null }; stop.send = list => { const names = new Set([...a.inputs.values()].map(i => i.name)); for (const o of a.outputs.values()) if (names.has(o.name)) for (const m of list) o.send(m) }; stop.outputs = () => [...a.outputs.values()].map(o => o.name); /** at: seconds from now for each message. */ stop.clock = (name, list) => { const now = performance.now(); for (const o of a.outputs.values()) if (o.name === name) for (const [byte, s] of list) o.send([byte], now + s * 1000) }; return stop      // only back to devices that are also inputs
}

// ---------- the beat clock: 24 ticks a beat, as every sequencer and drum machine reads it
export const CLOCK = { tick: 0xf8, start: 0xfa, stop: 0xfc }
/**
 * Ticks to send now. `at` is the beat position this moment, `bpm` the tempo, `ahead` how many seconds to prepare. `sent` is the last tick already sent, as a whole number of 24ths.
 * Returns { ticks: [[seconds from now]], sent, start }. `start` marks the tick that begins a bar when the clock hasn't started yet.
 */
export function clockTicks({ at, bpm, ahead = 0.12, sent = null, started = false, inBar = null }) {
  if (at === null || !(bpm > 0)) return { ticks: [], sent, start: null, started }; const per = 60 / bpm / 24, now = at * 24, to = now + ahead / per, ticks = []; let k = sent === null || sent < now - 24 || sent > to + 24 ? Math.ceil(now) - 1 : sent, start = null
  while (k + 1 <= to) { k++; const t = Math.max(0, (k - now) * per); if (!started && inBar !== null && k % 24 === 0 && ((inBar + Math.round(k / 24 - Math.floor(at))) % 4 + 4) % 4 === 0) { start = t; started = true } ticks.push(t) } return { ticks, sent: k, start, started }
}
/** Listens to somebody else's clock and says their tempo, once it is steady. */
export function clockReader() { let l = []; return { tick(ms) { if (l.length && ms - l.at(-1) > 400) l = []; l.push(ms); if (l.length > 97) l.shift() }, bpm() { if (l.length < 25) return null; const n = l.length - 1, mean = (l[n] - l[0]) / n, off = Math.sqrt(l.slice(1).reduce((s, x, i) => s + (x - l[i] - mean) ** 2, 0) / n); return off < mean * 0.35 ? 60000 / (mean * 24) : null }, reset() { l = [] } } }

// ---------- profiles: a mapping with a name, for each controller you own
const KEY = /^(cc:\d{1,2}:\d{1,3}|note:\d{1,2}:\d{1,3}|bend:\d{1,2}|key:.)$/
export const exportProfile = (name, map, device = null) => JSON.stringify({ kind: 'signal-dj-controller', version: 1, name, device, map }, null, 2)
/** Reads a shared profile. Unknown controls and odd keys are left out and counted, never guessed. */
export function importProfile(text, known) { let j; try { j = JSON.parse(text) } catch { throw Error('That file can’t be read.') } if (j?.kind !== 'signal-dj-controller' || typeof j.map !== 'object' || !j.map) throw Error('That isn’t a controller profile from Signal.'); if (j.version > 1) throw Error('This profile was made by a newer version.'); const all = Object.entries(j.map), good = all.filter(([k, c]) => KEY.test(k) && known.includes(c)); if (!good.length) throw Error('None of its controls exist here.'); return { name: String(j.name ?? 'Imported').slice(0, 60), device: typeof j.device === 'string' ? j.device.slice(0, 120) : null, map: Object.fromEntries(good), left: all.length - good.length } }
/** The profile for what is plugged in: the one kept for a device by that name, if any. */
export const profileFor = (profiles, names) => Object.entries(profiles).find(([, p]) => p.device && names.includes(p.device))?.[0] ?? null
