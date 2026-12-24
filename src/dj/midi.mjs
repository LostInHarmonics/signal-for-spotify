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
export async function connect(onmessage, onchange) {
  const a = await navigator.requestMIDIAccess({ sysex: false }), hook = () => { for (const i of a.inputs.values()) i.onmidimessage = e => onmessage(parse(e.data)); onchange([...a.inputs.values()].map(i => i.name)) }
  a.onstatechange = hook; hook()
  const stop = () => { a.onstatechange = null; for (const i of a.inputs.values()) i.onmidimessage = null }; stop.send = list => { const names = new Set([...a.inputs.values()].map(i => i.name)); for (const o of a.outputs.values()) if (names.has(o.name)) for (const m of list) o.send(m) }; return stop      // only back to devices that are also inputs
}
