import * as M from '../core/mix.mjs'
import { camelot } from '../core/harmony.mjs'
import { chords, downbeats, chordAt, chordName } from '../core/chords.mjs'

const strip = () => ({ gain: 1, low: 0, mid: 0, high: 0, filter: 0 })
const blank = i => ({ i, role: 'empty', song: null, beats: [], bars: [], raw: null, grid: {}, sections: [], parts: [], segs: null, cues: [], entry: null, tempo: 1, strip: strip(), fx: { echo: 0, reverb: 0, flanger: 0, gate: 0 }, level: 0, loading: false, vocals: null, chords: [], barsBy: null })
const spare = () => ({ song: null, len: 0, count: 0, start: 0, at: null, bpm: null, gain: 0.8, low: 0, filter: 0, rate: 1, off: 0, level: 0 })

/**
 * Two decks. One is Spotify itself ('live'); the other holds the next song ('ready') or, during a mix, a loop of the song that is leaving ('loop').
 * `lab` is the link to Signal Audio, `P` Spotify's platform, `sig` the music engine. Everything timed is driven by the helper's messages, 25 a second, so it also works while the window is covered.
 */
export function createEngine({ P, lab, sig, position, tell, say, store }) {
  const A = P.PlayerAPI, D = [blank(0), blank(1)], opt = { x: 0, sync: true, beats: 16, hold: 4, auto: false, bassSwap: true, fade: true, style: 'blend', echoBeats: 0.75, gateBeats: 0.5, keep: true, matchKey: true, drums: true, roll: false, arrange: true, pads: false, voices: true, quant: 'beat', slip: false, rescue: true, flangerBeats: 16, cue: 0, cueGain: 0.7, cueUid: null, clockOut: null, ...store.get('dj:options', {}), x0: 0 }
  let V = 0, H = null, mix = null, on = false, mixer = null, rate = 1, sent = '', offset = 0, dead = false, over = [null, null], bias = 0, trail = [], asked = 0, gated = 0, shift = 0, played = new Set(), missing = false
  const X = [spare(), spare()]; let ghost = null, saved = false, rehearsal = null, outputs = [], cueSays = null
  const state = () => A._state ?? {}, uri = () => state().item?.uri ?? null, paused = () => !!state().isPaused || !state().item, pos = () => position() / 1000, idOf = u => u?.split(':')[2]
  const keepOptions = () => { const { x, x0, auto, ...o } = opt; store.set('dj:options', o) }
  const bpmOf = (d, t = d.i === V ? pos() : d.entry ?? M.wayIn(d)) => M.markedBpm(d.beats, t) ?? d.song?.bpm ?? null, pace = () => lab.pace?.() ?? 1

  // ---- sending the mixer's settings
  function push() {
    if (dead) return; const g = M.crossfade(opt.x), s = d => { const v = over[d.i]; return { ...d.strip, gain: d.strip.gain * g[d.i], low: Math.max(-40, d.strip.low + (v?.low ?? 0)), filter: Math.max(-1, Math.min(1, d.strip.filter + (v?.filter ?? 0))) } }, live = D[V], loop = H === null ? D[1 - V] : D[H], beat = 60 / (bpmOf(live) || 120) / pace(), fx = d => ({ ...d.fx, echo: Math.max(d.fx.echo, over[d.i]?.echo ?? 0), reverb: Math.max(d.fx.reverb, over[d.i]?.reverb ?? 0), beat: Math.round(Math.max(0.2, Math.min(2, beat)) * 1e4) / 1e4, echoBeats: opt.echoBeats, gateBeats: opt.gateBeats, flangerBeats: opt.flangerBeats }); lastFx = [fx(live), fx(loop)]
    const o = { on, live: { ...s(live), open: !(H === V || mix?.closed) }, loop: { ...s(loop), open: over[loop.i]?.open ?? true }, rate, keep: opt.keep, shift, liveFx: lastFx[0], loopFx: lastFx[1], cue: opt.cueUid ? opt.cue : 0, extra: X.map(x => ({ gain: x.gain, low: x.low, mid: 0, high: 0, filter: x.filter, open: x.len > 0, rate: Math.round(x.rate * 1e4) / 1e4 })) }
    need(); const k = JSON.stringify(o); if (k === sent) return; sent = k; lab.setDesk(o); tell()
  }
  let lastFx = null
  function power(v) { on = v; sent = ''; if (!v) stopLoop(); push(); store.set('dj:on', v); tell() }

  // ---- songs
  async function details(d) {
    const s = d.song, mine = s.uri; d.loading = true; tell()
    const [a, cues] = await Promise.all([sig().spotify.analysis(s.id).catch(() => null), sig().call('getUser', { key: 'cue:' + s.id }).catch(() => null)])
    if (d.song?.uri !== mine) return; const t = a?.track
    d.raw = { beats: a?.beats?.map(b => b.start) ?? [], bars: a?.bars?.map(b => b.start) ?? [] }; d.grid = store.get('dj:grids', {})[s.id] ?? {}; Object.assign(d, M.fixGrid(d.raw.beats, d.raw.bars, d.grid)); d.sections = (a?.sections ?? []).map(x => ({ start: x.start, duration: x.duration, loudness: x.loudness })); d.cues = cues ?? []; d.loading = false
    if (a?.segments?.length) { const f = new Float32Array(a.segments.length * 3); a.segments.forEach((x, i) => f.set([x.start, x.loudness_max, x.timbre?.[1] ?? 0], i * 3)); d.segs = f } else d.segs = null
    // where the "one" is, checked against chords and changes in the sound; the listener's own correction always wins
    const one = a && d.grid.first == null && (d.grid.scale ?? 1) === 1 ? downbeats(a) : null; if (one && one.size === 4 && one.agrees === false && one.sure > 0.25) { d.bars = one.bars.map(b => b + (d.grid.shift ?? 0)); d.barsBy = 'sound' } else d.barsBy = null; d.chords = a ? chords(a) : []
    window.__lyrics?.lines?.(s.id, s.im).then(l => { if (d.song?.uri === mine) { d.vocals = M.vocalSpans(l); tell() } }).catch(() => {})
    if (t) { s.bpm = t.tempo > 0 ? Math.round(t.tempo * 10) / 10 : s.bpm ?? null; if (t.key >= 0) { s.key = t.key; s.mode = t.mode; s.code = camelot(t.key, t.mode).code } s.d ||= Math.round(t.duration * 1000) }
    d.parts = M.nameParts(d.sections, (s.d ?? 0) / 1000, 0); tell(); push()
    sig().spotify.audio([s.id], { found: (_, f) => { if (f && d.song?.uri === mine) { d.parts = M.nameParts(d.sections, (s.d ?? 0) / 1000, (f.dance ?? 0) * 0.5 + (f.instrumental ?? 0) * 0.5 + (f.energy > 0.7 ? 0.1 : 0)); d.song.energy ??= f.energy; tell() } } }).catch(() => {})
  }
  const songOf = i => ({ uri: i.uri, id: idOf(i.uri), n: i.name, a: (i.artists ?? []).map(x => x.name).join(', ') || i.metadata?.artist_name || '', im: (i.images?.at?.(-1)?.url ?? i.album?.images?.[0]?.url ?? i.metadata?.image_url ?? '').replace('spotify:image:', 'https://i.scdn.co/image/'), d: i.duration?.milliseconds ?? +state().duration ?? null, bpm: null })
  function fill(i, song, role) { D[i] = { ...blank(i), role, song: { ...song }, strip: D[i].strip, fx: D[i].fx }; if (/^spotify:track:/.test(song.uri)) details(D[i]); tell() }
  /** Follows what Spotify plays, whoever started it. */
  function follow() {
    bridge(); const u = uri(); if (!u) return tell(); if (mix && mix.to === V && mix.uri !== u && !mix.arrived) return tell()
    if (D[V].song?.uri !== u) { if (H === V) stopLoop(); if (mix) end(); fill(V, songOf(state().item), 'live'); log('Spotify') } else { D[V].role = 'live'; if (mix?.uri === u && !mix.arrived) arrived() }
    tell()
  }
  function load(i, song) {
    if (i === H && mix) return say('That deck is still in the mix')
    if (i === V && uri()) { if (H === V) stopLoop(); A.play({ uri: song.uri }, {}, {}); return }
    fill(i, song, 'ready')
  }
  // ---- effects on the beat
  /** Beats until the next beat or bar of the live song. */
  const wait = () => { const d = D[V], t = pos(), at = M.beatAt(d.beats, t); return opt.quant === 'off' || at === null || paused() ? 0 : M.untilBeat(at, bpmOf(d), opt.quant === 'bar' ? 4 : 1, M.beatInBar(d.beats, d.bars, t) ?? 0) / pace() }
  /** Turns an effect on or off exactly on the next beat (or bar): the helper gets the time, not a late message. */
  function hit(i, id, amount = 0.7) { if (!on) return say('Turn the mixer on first'); const d = D[i], v = d.fx[id] > 0 ? 0 : amount, s = wait(); if (s < 0.03) { d.fx[id] = v; if (id === 'gate' && v) gated = 0; push(); return tell() } const which = i === V ? 0 : 1, next = [{ ...lastFx?.[0] }, { ...lastFx?.[1] }]; next[which][id] = v; lab.deck({ fxIn: s, live: next[0], loop: next[1] }); d.due = { ...d.due, [id]: v }; tell(); setTimeout(() => { if (dead) return; d.fx[id] = v; if (d.due) delete d.due[id]; if (id === 'gate' && v) gated = 0; push(); tell() }, s * 1000 + 30) }

  // ---- decks 3 and 4: loops of whatever was playing, kept until you stop them
  function capture(k, count) {
    if (!on) return say('Turn the mixer on first'); const x = X[k], d = D[V]; if (x.len) return clear(k); const l = M.lastBeats(d.beats, count >= 4 ? d.bars : [], pos(), count); if (!l) return say(d.beats.length ? 'Play a little more of the song first' : 'Spotify has no beats for this song')
    const r = pace(); if (l.end - l.start > 19 * r) return say('That is too long. Take fewer beats.'); lab.deck({ deck: k, keep: (l.end - l.start) / r, ago: Math.max(0, pos() - l.end) / r }); Object.assign(x, spare(), { gain: x.gain, song: { n: d.song.n, a: d.song.a, uri: d.song.uri }, count, len: (l.end - l.start) / r, bpm: count * 60 / ((l.end - l.start) / r), rate: 1, at: performance.now() }); push(); tell()
  }
  function clear(k) { lab.deck({ deck: k, clear: 1 }); Object.assign(X[k], spare(), { gain: X[k].gain }); push(); tell() }
  /** Holds decks 3 and 4 on the live song's beats: once by a jump, then by bending their tempo very slightly. */
  function follow34(m) {
    if (!m.extra) return; const d = D[V], live = (bpmOf(d) || 0) * pace(), at = live ? M.beatAt(d.beats, pos()) : null; let moved = false
    X.forEach((x, k) => { const e = m.extra[k]; x.level = e.level; if (!x.len) return; if (!e.len) { if (performance.now() - x.at > 600) { Object.assign(x, spare(), { gain: x.gain }); moved = true } return } if (!live || at === null || paused() || !opt.sync || mix?.closed) return
      const want = M.matchRate(x.bpm, live) ?? 1, ratio = M.beatRatio(x.bpm, want, live), mine = e.phase / x.len * x.count, off = M.ahead(at, mine, ratio, live) * live / 60; x.off = off * 60 / live; if (Math.abs(off) > 0.12 && performance.now() - (x.jumped ?? 0) > 700) { x.jumped = performance.now(); lab.deck({ deck: k, shift: off / ratio * x.len / x.count }) } const r = M.nudge(want, Math.abs(off) < 0.01 || Math.abs(off) > 0.12 ? 0 : off); if (Math.abs(r - x.rate) > 0.0005) { x.rate = r; moved = true } }); if (moved) push()
  }

  // ---- slip: the song goes on underneath, and you come back to where it would have been
  function slipFrom() { if (opt.slip && !ghost && !paused() && !mix) ghost = { t: pos(), at: performance.now(), uri: uri() } }
  function slipBack() { const g = ghost; ghost = null; if (!g || g.uri !== uri()) return tell(); A.seekTo(Math.round((g.t + (performance.now() - g.at) / 1000 * pace()) * 1000)); tell() }

  // ---- when something goes wrong
  /** Puts everything that shapes the sound back to neutral and keeps the music going. */
  function rescue(why = 'Everything is back to normal') { if (rehearsal) rehearsal = null; if (mix && !mix.arrived) cancel(); else if (mix) end(); if (H !== null) stopLoop(); X.forEach((x, k) => x.len && clear(k)); for (const d of D) { d.strip = strip(); d.fx = { echo: 0, reverb: 0, flanger: 0, gate: 0 }; d.due = null } over = [null, null]; shift = 0; ghost = null; saved = false; opt.x = V ? 1 : -1; sent = ''; push(); if (paused()) A.resume().catch(() => {}); say(why); tell() }
  /** Spotify is loading in the middle of a song: loop the last beats until it goes on, so the room doesn't fall silent. */
  let calm = 0; function bridge() { if (!on || !opt.rescue || mix || dead) return; const stuck = !!state().isBuffering && !state().isPaused; if (stuck && !saved && H === null && performance.now() - calm > 3000) { const d = D[V], l = M.lastBeats(d.beats, d.bars, Math.max(0, pos() - 0.2), 4); if (!l) return; saved = true; H = V; rate = 1; d.loop = { ...l, count: 4 }; lab.deck({ grab: (l.end - l.start) / pace(), ago: 0.05 }); push(); say('Spotify is loading. Looping the last beats until it goes on.'); tell() } else if (!stuck && saved) { saved = false; calm = performance.now(); stopLoop() } }
  const unload = i => { if (i !== V && i !== H) { D[i] = { ...blank(i), strip: D[i].strip, fx: D[i].fx }; tell() } }

  // ---- loops
  function grab(l) { const r = pace(), now = pos(); lab.deck({ grab: (l.end - l.start) / r, ago: Math.max(0, now - l.end) / r }) }
  /** Repeats the last beats of the live song in place. The song keeps moving underneath, so letting go puts you where it would have been. */
  function loop(count) {
    if (!on) return say('Turn the mixer on first'); if (mix) return say('Wait until the mix is done'); const d = D[V]
    if (H === V && d.loop?.count === count) return stopLoop()
    const l = H === V && d.loop ? { start: d.loop.start, end: d.loop.start + (d.loop.end - d.loop.start) * count / d.loop.count } : M.lastBeats(d.beats, count >= 4 ? d.bars : [], pos(), count)
    if (!l) return say(d.beats.length ? 'Play a little more of the song first' : 'Spotify has no beats for this song'); if (l.end > pos()) return say('That much hasn’t been played yet')
    H = V; rate = 1; d.loop = { ...l, count }; grab(l); push(); tell()
  }
  /** Halves, doubles or moves the loop that is running. */
  function reloop(scale, by = 0) { const d = D[V]; if (H !== V || !d.loop) return; const beatLen = (d.loop.end - d.loop.start) / d.loop.count, count = d.loop.count * scale; if (count < 0.25 || count > 32) return; const l = { start: d.loop.start + by * beatLen, end: d.loop.start + by * beatLen + beatLen * count }; if (l.end > pos()) return say('That much hasn’t been played yet'); if (l.start < 0) return; d.loop = { ...l, count }; grab(l); tell() }
  function stopLoop() { if (H === null) return; const d = D[H]; d.loop = null; if (H !== V) d.role = d.song ? 'ready' : 'empty'; H = null; rate = 1; lab.deck({ drop: 1 }); push(); tell() }

  // ---- mixing from the live deck to the other one
  function start({ cut = false } = {}) {
    ghost = null; saved = false
    const from = V, to = 1 - V, a = D[from], b = D[to]; if (mix) return say('A mix is already running'); if (b.role !== 'ready') return say('Load a song on the other deck first')
    if (!on || cut || paused()) { if (H !== null) stopLoop(); V = to; b.role = 'live'; a.role = a.song ? 'ready' : 'empty'; opt.x = to ? 1 : -1; mix = null; log('Switch'); A.play({ uri: b.song.uri }, {}, {}).then(() => { const t = b.entry ?? M.wayIn(b); if (t > 1) after(() => uri() === b.song.uri, () => A.seekTo(Math.round(t * 1000))) }); push(); return tell() }
    const now = pos(), l = H === from && a.loop ? a.loop : (opt.voices ? M.quietLoop(a.beats, a.bars, a.vocals, now, opt.hold) : null) ?? M.lastBeats(a.beats, a.bars, now, opt.hold) ?? (now > 5 ? { start: now - 4, end: now } : null); if (!l) return say('Play a little more of the song first')
    const count = a.beats.length ? l.count ?? opt.hold : 0
    if (H !== from) grab(l); a.loop = { ...l, count, pace: pace() }; a.role = 'loop'; H = from; V = to; b.role = 'live'; offset = bias = 0; trail = []; shift = opt.matchKey && opt.keep ? M.keyShift(a.song, b.song) : 0; played.add(a.song.uri)
    mix = { from, to, uri: b.song.uri, closed: true, arrived: false, at: performance.now(), step: 'loop', p: 0, x: opt.x, beats: opt.beats }; push(); tell()
  }
  /** Called once Spotify plays the new song: moves it to just before its way in. It stays silent until its beats meet the loop's. */
  function arrived() {
    const b = D[mix.to]; mix.arrived = true; mix.step = 'match'; const want = b.entry ?? M.wayIn(b), long = opt.beats * 60 / ((bpmOf(b, want) || 120) * b.tempo), t = opt.voices && b.entry === null ? M.quietEntry(b.bars, b.vocals, want, long).t : want; mix.in = t; log(M.STYLES[opt.style], { style: opt.style, beats: opt.beats, in: Math.round(t * 10) / 10, out: Math.round((D[mix.from].loop?.end ?? 0) * 10) / 10, from: D[mix.from].song?.n }); const lead = Math.min(4, t); mix.seek = Math.max(0, t - lead); if (lab.slow.rate !== b.tempo) lab.setSlow(b.tempo)
    if (mix.seek > 0.5) A.seekTo(Math.round(mix.seek * 1000)); mix.at = performance.now(); mix.open = lead
    const l = D[mix.from].loop, was = l?.count ? l.count * 60 / (l.end - l.start) * (l.pace || 1) : 0, is = (bpmOf(b, t) || 0) * b.tempo, r = M.matchRate(was, is); mix.bpm = is; mix.ratio = r ? M.beatRatio(was, r, is) : 1; mix.rate = opt.sync && r ? r : 1; rate = mix.rate; push(); tell()
  }
  /** Beats of the loop and of the live song right now, each counted from a bar line where one is known. */
  function beatsNow() {
    const lo = H === null ? null : D[H].loop, d = D[V]; if (!lo?.count || !mixer?.looping || !mixer.len || !d.beats.length) return null
    const t = pos(), live = M.beatAt(d.beats, t), dt = (performance.now() - mixer.at) / 1000; if (live === null) return null; return { loop: ((mixer.phase + dt * rate) / mixer.len % 1) * lo.count, live, t }
  }
  function end() { const m = mix; mix = null; over = [null, null]; shift = 0; if (m) { opt.x = m.to ? 1 : -1; if (H === m.from) { const d = D[m.from]; d.loop = null; d.role = d.song ? 'ready' : 'empty'; H = null; rate = 1; lab.deck({ drop: 1 }) } if (m.apart !== undefined && history.length && history.at(-1).mix) { history.at(-1).mix.apart = Math.round(Math.abs(m.apart) * 1000); store.set('dj:history', history) } if (rehearsal && m.arrived) rehearsal.done = performance.now() } push(); tell() }
  /** Gives up on a mix without stopping the music. */
  function cancel(why) { if (!mix) return; if (!mix.arrived) { const m = mix; mix = null; over = [null, null]; shift = 0; V = m.from; H = m.from; D[m.to].role = 'ready'; D[m.from].role = 'live'; stopLoop(); push() } else end(); if (why) say(why) }
  const waits = []; function after(test, run, ms = 8000) { waits.push({ test, run, until: performance.now() + ms }) ; pumpWaits() }
  function pumpWaits() { for (const w of waits.splice(0)) { if (w.test()) w.run(); else if (performance.now() < w.until) waits.push(w) } if (waits.length && !on) setTimeout(pumpWaits, 150) }

  /** Readings 25 times a second only while something depends on them; the mixer may stay on all day. */
  function need() { lab.every?.('dj', !on ? null : mix || rehearsal || H !== null || waits.length || opt.clockOut || D.some(d => d.due && Object.keys(d.due).length) || X.some(x => x.len > 0) || (globalThis.__djViews?.size && !globalThis.document?.hidden) ? 0.04 : opt.auto ? 0.1 : 0.25) }
  /** Once for every reading while the mixer is on. */
  function beat(m) {
    mixer = m; if (dead) return; if (!m) { if (mix || H !== null) { mix && (D[mix.from].role = 'ready'); mix = null; H = null; D[V].loop = null; over = [null, null] } sent = ''; return tell() }
    pumpWaits(); D[V].level = m.live ?? 0; D[1 - V].level = H === null ? 0 : m.loop ?? 0; if (H === V) D[V].level = m.loop ?? 0; missing = !!m.failed
    if (m.refused) { if (mix) cancel('Not enough of this song has been heard yet'); else { D[V].loop = null; H = null; push(); say('Not enough of this song has been heard yet'); tell() } return }
    if ('sure' in m && mix) { const t = performance.now(), l = trail.filter(x => t - x[0] < 3000); if (l.length > 20) { mix.sure = m.sure; if (m.ahead !== null) bias = M.trueUp(bias, m.ahead, l.reduce((s, x) => s + x[1], 0) / l.length, m.sure) } return }
    pulse(); follow34(m); if (mix) step(); else if (rehearsal) rehearse(); else if (opt.auto) automatic(); clock(); live(); api.meters?.(); need()
  }
  function step() {
    const now = performance.now(), age = (now - mix.at) / 1000
    if (mix.step === 'loop') { if (mixer.looping) { mix.step = 'song'; mix.at = now; A.play({ uri: mix.uri }, {}, {}).catch(() => cancel('Spotify couldn’t play that song')); tell() } else if (age > 2) cancel('The loop didn’t start'); return }
    if (mix.step === 'song') { if (uri() === mix.uri) arrived(); else if (age > 10) cancel('Spotify didn’t start that song'); return }
    const b = beatsNow(), live = (bpmOf(D[V]) || mix.bpm || 120) * pace(), marked = b && opt.sync ? M.ahead(b.live, b.loop, mix.ratio ?? 1, live) : 0, apart = b && opt.sync ? marked + bias + offset * 60 / live : 0, off = apart * live / 60; if (b && opt.sync) { const r = M.nudge(mix.rate, Math.abs(off) < 0.008 || (mix.closed && Math.abs(off) > 0.25 && !mix.jumps) ? 0 : off); if (Math.abs(r - rate) > 0.0005) { rate = r; push() } } mix.off = off; mix.apart = apart
    if (b && opt.sync) { trail.push([now, marked]); if (trail.length > 120) trail.shift(); if (opt.drums && now - asked > 700 && mix.arrived) { asked = now; lab.deck({ compare: 1 }) } }
    if (mix.step === 'match') {
      if (paused() || age < 0.7) return; const t = pos(), due = t >= mix.seek + mix.open - 0.02
      if (b && opt.sync && !mix.barred && Math.abs(off) < 0.12 && D[H].loop.count % 4 === 0 && mix.ratio === 1) { const inBar = M.beatInBar(D[V].beats, D[V].bars, b.t); if (inBar !== null) { const k = ((inBar - Math.floor(b.loop + 0.12)) % 4 + 4) % 4; if (k) lab.deck({ skip: k * mixer.len / D[H].loop.count }) } mix.barred = true }
      // The new song can't be heard yet, so it may jump. That is quicker than bending the loop's tempo, which can be heard.
      if (b && opt.sync && Math.abs(off) > 0.25 && !mix.jumps && now - (mix.jumped ?? 0) > 900) { mix.jumps = (mix.jumps ?? 0) + 1; mix.jumped = now; A.seekTo(Math.max(0, Math.round((t - apart * pace()) * 1000))); return }
      const inBar = M.beatInBar(D[V].beats, D[V].bars, t), onBar = inBar === null || inBar === 0 && M.beatAt(D[V].beats, t) % 1 < 0.2; if ((due && Math.abs(off) < 0.06 && (onBar || (mix.wait ??= now) < now - 2600)) || age > mix.open + 5) { mix.closed = false; mix.step = opt.fade ? 'fade' : 'hand'; mix.at = now; mix.t0 = t; trail = []; mix.x = opt.fade ? (mix.from ? 1 : -1) : opt.x; push(); tell() } return
    }
    if (mix.step === 'fade') {
      if (paused()) return; const len = (opt.style === 'cut' ? 0.01 : mix.beats) * 60 / ((bpmOf(D[V]) || 120) * pace()); mix.p = Math.max(mix.p, Math.min(1, (pos() - mix.t0) / (len * pace()))); const m = M.mixAt(mix.p, { style: opt.style, bassSwap: opt.bassSwap, from: mix.x }); opt.x = m.x; over[mix.from] = m.out; over[mix.to] = m.in; push(); if (mix.p >= 1) end()
    }
  }
  /** Keeps the gate on the beat while it is in use. */
  function pulse() { const t = performance.now(); if (t - gated < 1500 || !D.some(d => d.fx.gate > 0 || d.fx.flanger > 0)) return; gated = t; const d = D[V], at = M.beatAt(d.beats, pos()); if (at !== null) lab.deck({ align: (1 - at % 1) * 60 / (bpmOf(d) || 120) / pace(), beats: Math.floor(at) + 1 }) }
  /** What has been played here, newest last. Kept on this Mac. */
  const history = store.get('dj:history', []); function log(how, about) { const s = D[V].song; if (rehearsal || !s || history.at(-1)?.uri === s.uri && Date.now() - history.at(-1).at < 6e5) return; const { segs, ...song } = s; history.push({ ...song, how, at: Date.now(), ...(about ? { mix: about } : {}) }); if (history.length > 200) history.splice(0, history.length - 200); store.set('dj:history', history) }
  /** Starts the next mix by itself, early enough that Spotify never moves on first. */
  function automatic() {
    const d = D[V], o = D[1 - V]; if (paused() || !d.song?.d || H !== null) return; const left = d.song.d / 1000 - pos()
    if (o.role !== 'ready' || played.has(o.song.uri)) { if (left < 60 && !automatic.asked) { automatic.asked = d.song.uri; const n = api.next?.(played, d.song); if (n) load(1 - V, n) } return } if (automatic.asked !== d.song.uri) automatic.asked = null
    const lead = M.mixLead(bpmOf(d), opt.beats), out = opt.arrange ? M.wayOut(d.parts, d.song.d / 1000, lead) : null; if ((left < lead || out !== null && pos() >= out - 0.2) && pos() > 15) { automatic.asked = null; start() }
  }
  // ---- trying a mix before it counts
  /** Plays the change-over now: from a few bars before the planned way out, through the mix, and then back to where you were. Nothing goes into the history. */
  function startRehearsal() {
    if (rehearsal) return stopRehearsal(); const b = D[1 - V]; if (!on) return say('Turn the mixer on first'); if (mix) return say('A mix is already running'); if (b.role !== 'ready') return say('Load a song on the other deck first'); if (H !== null) stopLoop()
    const p = api.plan(), a = D[V]; rehearsal = { a: { ...a.song }, b: { ...b.song }, t: pos(), paused: paused(), from: V, out: p.out, entry: b.entry, tempo: b.tempo, step: 'run', list: state().context?.uri ?? null, uid: state().item?.uid ?? null }; const bpm = bpmOf(a) || 120; A.seekTo(Math.max(0, Math.round((p.out - 16 * 60 / bpm) * 1000))); if (rehearsal.paused) A.resume().catch(() => {}); tell()
  }
  function rehearse() { const r = rehearsal; if (r.step === 'run') { if (uri() !== r.a.uri) { rehearsal = null; return tell() } if (!paused() && pos() >= r.out - 0.05) { r.step = 'mix'; start() } } else if (r.step === 'mix' && r.done && performance.now() - r.done > 6000) stopRehearsal() }
  function stopRehearsal() { const r = rehearsal; rehearsal = null; if (!r) return; if (mix) mix.arrived ? end() : cancel(); const back = () => { A.seekTo(Math.round(r.t * 1000)); if (r.paused) A.pause().catch(() => {}); if (D[1 - V].song?.uri !== r.b.uri) { fill(1 - V, r.b, 'ready') } D[1 - V].entry = r.entry; D[1 - V].tempo = r.tempo; opt.x = V ? 1 : -1; push(); tell() }; if (uri() === r.a.uri) back(); else { const alone = () => A.play({ uri: r.a.uri }, {}, {}); (/^spotify:(playlist|album|artist|user|collection)/.test(r.list ?? '') ? A.play({ uri: r.list }, {}, { skipTo: r.uid ? { uid: r.uid, uri: r.a.uri } : { uri: r.a.uri } }).catch(alone) : alone()).then(() => after(() => uri() === r.a.uri, back)) } }      // back into the playlist it came from, so the songs after it are the same as before

  // ---- the beat clock for drum machines and other programs
  let ticking = { sent: null, started: false }; function clock() {
    const send = api.sendClock; if (!opt.clockOut || !send) return; const d = D[V], t = pos(), at = paused() ? null : M.beatAt(d.beats, t); if (at === null) { if (ticking.started) { send(opt.clockOut, [[0xfc, 0]]); ticking = { sent: null, started: false } } return }
    const r = api.clockTicks({ at, bpm: (bpmOf(d) || 120) * pace(), sent: ticking.sent, started: ticking.started, inBar: M.beatInBar(d.beats, d.bars, t) ?? Math.floor(at) % 4 }); const l = r.ticks.map(s => [0xf8, s]); if (r.start !== null) l.push([0xfa, Math.max(0, r.start - 0.001)]); if (l.length) send(opt.clockOut, l); ticking = { sent: r.sent, started: r.started }
  }
  const heard = lab.onExtra; lab.onExtra = d => { heard?.(d); if (dead) return; if (d.outputs) { outputs = d.outputs; tell() } if (d.cue) { cueSays = d.cue; tell() } }
  function phones() { lab.sendCue?.(on && opt.cue && opt.cueUid ? { uid: opt.cueUid, gain: opt.cueGain } : { uid: null, gain: 0 }) }
  let live = () => {}

  const ev = A._events ?? A.getEvents?.(); ev?.addListener?.('update', follow); lab.onMixer = beat
  const api = {
    D, X, opt, history, hit, capture, clear, slipFrom, slipBack, rescue, startRehearsal, stopRehearsal, follow, load, unload, loop, reloop, stopLoop, start, end, cancel, power, push,
    get on() { return on }, get live() { return V }, get mix() { return mix }, get loopDeck() { return H }, get mixer() { return mixer }, get rate() { return rate }, get missing() { return missing }, pos, paused, pace, beatsNow, next: null,
    onLive: f => { live = f }, sendClock: null, clockTicks: null,
    get rehearsal() { return rehearsal }, get slipping() { return !!ghost }, get outputs() { return outputs }, get cueSays() { return cueSays }, get saved() { return saved },
    /** What the next mix will do. Null without two songs. */
    plan() { const a = D[V], b = D[1 - V]; return a.song && b.song ? M.planMix(a, b, { now: pos(), beats: opt.beats, hold: opt.hold, arrange: opt.arrange, sync: opt.sync, matchKey: opt.matchKey && opt.keep, voices: opt.voices, tempo: b.tempo }) : null },
    /** The chord the listener hears on a deck, and the next one. */
    chord(i, t) { const l = D[i].chords, k = l.length ? chordAt(l, t) : -1; return k < 0 ? null : { now: chordName(l[k]), next: chordName(l[k + 1]), left: l[k].end - t, sure: l[k].sure } },
    extra(k, patch) { Object.assign(X[k], patch); push() },
    findOutputs: () => lab.askOutputs?.(),
    phones(patch) { Object.assign(opt, patch); keepOptions(); phones(); push(); tell() },
    set(patch) { Object.assign(opt, patch); keepOptions(); push(); tell() },
    strip(i, patch) { Object.assign(D[i].strip, patch); push() },
    fx(i, patch) { Object.assign(D[i].fx, patch); if (patch.gate) gated = 0; push() },
    forget() { history.length = 0; store.set('dj:history', history); tell() },
    /** Corrects the beat marks of a song and remembers it: { shift, scale, first }, or null to go back to Spotify's. */
    regrid(i, patch) { const d = D[i]; if (!d.raw?.beats.length) return say('This song has no beats to correct'); d.grid = patch ? { ...d.grid, ...patch } : {}; Object.assign(d, M.fixGrid(d.raw.beats, d.raw.bars, d.grid)); const all = store.get('dj:grids', {}); if (patch) all[d.song.id] = d.grid; else delete all[d.song.id]; store.set('dj:grids', all); if (H === i) stopLoop(); tell() },
    /** Makes the beat nearest to now the first of its bar. */
    barHere(i) { const d = D[i], t = i === V ? pos() : d.entry ?? 0; if (!d.beats.length) return say('This song has no beats to correct'); let k = 0; d.beats.forEach((b, j) => { if (Math.abs(b - t) < Math.abs(d.beats[k] - t)) k = j }); api.regrid(i, { first: k % 4 }) },
    suggest(i) { const d = D[i], l = M.suggestCues(d.sections, d.bars); l.length ? saveCues(d, l) : say('Spotify has no sections for this song') },
    get shift() { return shift },
    fader(x) { opt.x = Math.max(-1, Math.min(1, x)); if (mix?.step === 'fade') { mix.step = 'hand'; tell() } push() },
    tempo(i, v) { const d = D[i]; if (i === H && H !== V) { if (mix) mix.rate = v; opt.sync = false; rate = v; push() } else { d.tempo = Math.min(1, v); if (i === V) lab.setSlow(d.tempo) } tell() },
    nudge(beats) { offset += beats }, resync() { offset = 0 },
    seek(i, t) { if (i === V) { slipFrom(); if (H === V) stopLoop(); A.seekTo(Math.max(0, Math.round(t * 1000))) } else { D[i].entry = t; tell() } },
    jump(n) { const d = D[V], at = M.beatAt(d.beats, pos()); if (at === null) return A.seekTo(Math.max(0, Math.round((pos() + n / 2) * 1000))); const k = Math.max(0, Math.min(d.beats.length - 1, Math.floor(at) + n)), f = at % 1, len = (d.beats[k + 1] ?? d.beats[k] + 0.5) - d.beats[k]; api.seek(V, d.beats[k] + f * len) },
    cue(i, n) { const d = D[i], c = d.cues[n]; if (c) return api.seek(i, c.t); const now = i === V ? pos() : d.entry ?? 0, k = d.beats.length ? d.beats.reduce((a, b) => Math.abs(b - now) < Math.abs(a - now) ? b : a) : now; saveCues(d, [...d.cues, { t: k, n: `Cue ${d.cues.length + 1}` }]) },
    uncue(i, n) { const d = D[i]; saveCues(d, d.cues.filter((_, k) => k !== n)) },
    play(i) { if (i === V) return (paused() ? A.resume() : A.pause()).catch(() => {}); start({ cut: true }) },
    stop() { ev?.removeListener?.('update', follow); if (lab.onMixer === beat) lab.onMixer = null; lab.onExtra = heard; lab.sendCue?.({ uid: null, gain: 0 }); dead = true },
  }
  function saveCues(d, list) { d.cues = list.sort((a, b) => a.t - b.t).slice(0, 8); sig().call('setUser', { key: 'cue:' + d.song.id, value: d.cues.length ? d.cues : null }).catch(() => say('That cue couldn’t be kept')); tell() }
  if (store.get('dj:on', false)) on = true
  follow(); push(); phones()
  return api
}
