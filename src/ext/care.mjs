/**
 * How careful to be with power. Decides how often graphs are redrawn and whether work may go on in the background. It never changes how music sounds.
 * lean: a Mac with 8 GB of memory or less. Things that can be made again are given back sooner there; nothing gets slower or looks different, except that looping videos rest.
 * mode: 'auto' follows the battery, Low Power Mode, heat, the Mac's size and whether anyone is using Spotify's window; 'full' and 'light' stay where you put them.
 */
export function careFor({ mode = 'auto', low = false, hot = false, battery = null, small = false, away = false, ram = 0 } = {}) {
  const on = !!battery?.on, level = battery?.level ?? 100, tight = low || hot || on && level <= 20, step = mode === 'full' ? 0 : mode === 'light' ? 2 : tight || on && away ? 2 : on || small || away ? 1 : 0
  return { step, frame: [0, 30, 62][step], ease: [1, 2, 4][step], lean: mode !== 'full' && ram > 0 && ram <= 8, background: mode === 'full' || mode === 'auto' && !on && !tight, why: mode === 'full' ? 'Always full speed' : mode === 'light' ? 'Always light' : low ? 'Low Power Mode is on' : hot ? 'Your Mac is hot' : on && level <= 20 ? `Battery at ${level}%` : on ? 'On battery' : away ? 'You’re using another app' : small ? 'This Mac has few processor cores' : 'Plugged in' }
}
/**
 * Whether Spotify's looping cover videos should stand still. They take more power than everything else on the screen together.
 * how: 'auto' while another app is in front, on battery, when power is short, or on a Mac with little memory (one video holds about 160 MB); 'play' never; 'still' always.
 */
export const stillVideos = (how, care) => how === 'still' || how !== 'play' && (care.step > 0 || !!care.lean)
/** Watts to percent of a full charge an hour. Null when either isn't known. */
export const perHour = (mw, wh) => mw >= 0 && wh > 0 ? mw / 1000 / wh * 100 : null

/**
 * Small jobs that run by themselves: one at a time, the longest waiting first, and only when their conditions hold.
 * list: [{ id, name, about, every (ms), needs: { online, power, idle }, on (default), run() -> text }]. A job that fails waits longer each time.
 */
export function createTasks({ list, load, save, ok, now = Date.now, later = setTimeout, cancel = clearTimeout, note = () => {}, tell = () => {} }) {
  let kept = load() ?? {}, busy = null, timer = 0, dead = false; const of = t => ({ on: t.on !== false, last: 0, fails: 0, said: '', ...kept[t.id] }), put = (id, p) => { kept = { ...kept, [id]: { ...kept[id], ...p } }; save(kept) }
  const due = t => { const s = of(t); return s.fails ? s.tried + Math.min(t.every, 18e5 * 2 ** (s.fails - 1)) : s.last + t.every }
  const why = t => Object.keys(t.needs ?? {}).filter(k => t.needs[k] && !ok(k))
  async function run(t, asked) { busy = t.id; tell(); const t0 = now(); try { const said = await t.run(); put(t.id, { last: now(), tried: now(), fails: 0, said: said ?? 'Done', ms: now() - t0 }) } catch (e) { put(t.id, { tried: now(), fails: of(t).fails + 1, said: e?.message ?? 'That didn’t work' }); if (!asked) note('task.' + t.id, e) } finally { busy = null; tell(); if (!dead) plan() } }
  function plan() {
    cancel(timer); if (dead || busy) return; const l = list.filter(t => of(t).on).map(t => [due(t), t]).sort((a, b) => a[0] - b[0]), ready = l.find(([at, t]) => at <= now() && !why(t).length); if (ready) return void run(ready[1])
    const next = l.find(([at]) => at > now())?.[0]; timer = later(plan, Math.min(Math.max(next ? next - now() : 36e5, 1000), l.some(([at]) => at <= now()) ? 10 * 6e4 : 6 * 36e5))      // something waits for its conditions: look again in ten minutes
  }
  return { plan, status: () => list.map(t => ({ id: t.id, name: t.name, about: t.about, every: t.every, ...of(t), due: due(t), waits: due(t) <= now() ? why(t) : [], running: busy === t.id })), set(id, on) { put(id, { on }); tell(); plan() }, runNow(id) { const t = list.find(x => x.id === id); if (t && !busy) return run(t, true) }, stop() { dead = true; cancel(timer) } }
}

/** Power as it is shown: whole milliwatts, or tens of them from one watt on. */
export const shownPower = mw => mw >= 1000 ? Math.round(mw / 10) * 10 : Math.round(mw)
/**
 * Averages every part over the same stretch of time, so the parts and their total describe the same moment. The total adds up what is shown.
 * add(parts) takes one reading and returns { parts, total, readings }. A part that wasn't running counts as nothing; memory is always the newest, because it isn't spent over time.
 */
export function costWindow(size = 15) {
  const kept = []
  return { add(now) {
    kept.push(now); if (kept.length > size) kept.shift(); const parts = {}
    for (const k of new Set(kept.flatMap(Object.keys))) { const mean = f => kept.reduce((s, r) => s + (r[k]?.[f] ?? 0), 0) / kept.length; parts[k] = { cpu: mean('cpu'), gpu: mean('gpu'), mw: shownPower(mean('mw')), mb: now[k]?.mb ?? 0 } }
    const sum = f => Object.values(parts).reduce((s, p) => s + p[f], 0); return { parts, total: { cpu: sum('cpu'), gpu: sum('gpu'), mw: sum('mw'), mb: sum('mb') }, readings: kept.length }
  } }
}
