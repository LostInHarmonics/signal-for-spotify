import * as M from '../core/mix.mjs'
import { camelot } from '../core/harmony.mjs'

const strip = () => ({ gain: 1, low: 0, mid: 0, high: 0, filter: 0 })
const blank = i => ({ i, role: 'empty', song: null, beats: [], bars: [], raw: null, grid: {}, sections: [], parts: [], segs: null, cues: [], entry: null, tempo: 1, strip: strip(), fx: { echo: 0, reverb: 0, flanger: 0, gate: 0 }, level: 0, loading: false })

/**
 * Two decks. One is Spotify itself ('live'); the other holds the next song ('ready') or, during a mix, a loop of the song that is leaving ('loop').
 * `lab` is the link to Signal Audio, `P` Spotify's platform, `sig` the music engine. Everything timed is driven by the helper's messages, 25 a second, so it also works while the window is covered.
 */
export function createEngine({ P, lab, sig, position, tell, say, store }) {
  const A = P.PlayerAPI, D = [blank(0), blank(1)], opt = { x: 0, sync: true, beats: 16, hold: 4, auto: false, bassSwap: true, fade: true, style: 'blend', echoBeats: 0.75, gateBeats: 0.5, keep: true, matchKey: true, drums: true, roll: false, arrange: true, pads: false, ...store.get('dj:options', {}), x0: 0 }
  let V = 0, H = null, mix = null, on = false, mixer = null, rate = 1, sent = '', offset = 0, dead = false, over = [null, null], bias = 0, trail = [], asked = 0, gated = 0, shift = 0, played = new Set(), missing = false
  const state = () => A._state ?? {}, uri = () => state().item?.uri ?? null, paused = () => !!state().isPaused || !state().item, pos = () => position() / 1000, idOf = u => u?.split(':')[2]
  const keepOptions = () => { const { x, x0, auto, ...o } = opt; store.set('dj:options', o) }
  const bpmOf = (d, t = d.i === V ? pos() : d.entry ?? M.wayIn(d)) => M.markedBpm(d.beats, t) ?? d.song?.bpm ?? null, pace = () => lab.pace?.() ?? 1

  // ---- sending the mixer's settings
  function push() {
    if (dead) return; const g = M.crossfade(opt.x), s = d => { const v = over[d.i]; return { ...d.strip, gain: d.strip.gain * g[d.i], low: Math.max(-40, d.strip.low + (v?.low ?? 0)), filter: Math.max(-1, Math.min(1, d.strip.filter + (v?.filter ?? 0))) } }, live = D[V], loop = H === null ? D[1 - V] : D[H], beat = 60 / (bpmOf(live) || 120) / pace(), fx = d => ({ ...d.fx, echo: Math.max(d.fx.echo, over[d.i]?.echo ?? 0), reverb: Math.max(d.fx.reverb, over[d.i]?.reverb ?? 0), beat: Math.round(Math.max(0.2, Math.min(2, beat)) * 1e4) / 1e4, echoBeats: opt.echoBeats, gateBeats: opt.gateBeats })
    const o = { on, live: { ...s(live), open: !(H === V || mix?.closed) }, loop: { ...s(loop), open: over[loop.i]?.open ?? true }, rate, keep: opt.keep, shift, liveFx: fx(live), loopFx: fx(loop) }
    const k = JSON.stringify(o); if (k === sent) return; sent = k; lab.setDesk(o); tell()
  }
  function power(v) { on = v; sent = ''; if (!v) stopLoop(); push(); store.set('dj:on', v); tell() }

  // ---- songs
  async function details(d) {
    const s = d.song, mine = s.uri; d.loading = true; tell()
    const [a, cues] = await Promise.all([sig().spotify.analysis(s.id).catch(() => null), sig().call('getUser', { key: 'cue:' + s.id }).catch(() => null)])
    if (d.song?.uri !== mine) return; const t = a?.track
    d.raw = { beats: a?.beats?.map(b => b.start) ?? [], bars: a?.bars?.map(b => b.start) ?? [] }; d.grid = store.get('dj:grids', {})[s.id] ?? {}; Object.assign(d, M.fixGrid(d.raw.beats, d.raw.bars, d.grid)); d.sections = (a?.sections ?? []).map(x => ({ start: x.start, duration: x.duration, loudness: x.loudness })); d.cues = cues ?? []; d.loading = false
    if (a?.segments?.length) { const f = new Float32Array(a.segments.length * 3); a.segments.forEach((x, i) => f.set([x.start, x.loudness_max, x.timbre?.[1] ?? 0], i * 3)); d.segs = f } else d.segs = null
    if (t) { s.bpm = t.tempo > 0 ? Math.round(t.tempo * 10) / 10 : s.bpm ?? null; if (t.key >= 0) { s.key = t.key; s.mode = t.mode; s.code = camelot(t.key, t.mode).code } s.d ||= Math.round(t.duration * 1000) }
    d.parts = M.nameParts(d.sections, (s.d ?? 0) / 1000, 0); tell(); push()
    sig().spotify.audio([s.id], { found: (_, f) => { if (f && d.song?.uri === mine) { d.parts = M.nameParts(d.sections, (s.d ?? 0) / 1000, (f.dance ?? 0) * 0.5 + (f.instrumental ?? 0) * 0.5 + (f.energy > 0.7 ? 0.1 : 0)); d.song.energy ??= f.energy; tell() } } }).catch(() => {})
  }
  const songOf = i => ({ uri: i.uri, id: idOf(i.uri), n: i.name, a: (i.artists ?? []).map(x => x.name).join(', ') || i.metadata?.artist_name || '', im: (i.images?.at?.(-1)?.url ?? i.album?.images?.[0]?.url ?? i.metadata?.image_url ?? '').replace('spotify:image:', 'https://i.scdn.co/image/'), d: i.duration?.milliseconds ?? +state().duration ?? null, bpm: null })
  function fill(i, song, role) { D[i] = { ...blank(i), role, song: { ...song }, strip: D[i].strip, fx: D[i].fx }; if (/^spotify:track:/.test(song.uri)) details(D[i]); tell() }
  /** Follows what Spotify plays, whoever started it. */
  function follow() {
    const u = uri(); if (!u) return tell(); if (mix && mix.to === V && mix.uri !== u && !mix.arrived) return tell()
    if (D[V].song?.uri !== u) { if (H === V) stopLoop(); if (mix) end(); fill(V, songOf(state().item), 'live'); log('Spotify') } else { D[V].role = 'live'; if (mix?.uri === u && !mix.arrived) arrived() }
    tell()
  }
  function load(i, song) {
    if (i === H && mix) return say('That deck is still in the mix')
    if (i === V && uri()) { if (H === V) stopLoop(); A.play({ uri: song.uri }, {}, {}); return }
    fill(i, song, 'ready')
  }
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
    const from = V, to = 1 - V, a = D[from], b = D[to]; if (mix) return say('A mix is already running'); if (b.role !== 'ready') return say('Load a song on the other deck first')
    if (!on || cut || paused()) { if (H !== null) stopLoop(); V = to; b.role = 'live'; a.role = a.song ? 'ready' : 'empty'; opt.x = to ? 1 : -1; mix = null; log('Switch'); A.play({ uri: b.song.uri }, {}, {}).then(() => { const t = b.entry ?? M.wayIn(b); if (t > 1) after(() => uri() === b.song.uri, () => A.seekTo(Math.round(t * 1000))) }); push(); return tell() }
    const now = pos(), l = H === from && a.loop ? a.loop : M.lastBeats(a.beats, a.bars, now, opt.hold) ?? (now > 5 ? { start: now - 4, end: now } : null); if (!l) return say('Play a little more of the song first')
    const count = a.beats.length ? l.count ?? opt.hold : 0
    if (H !== from) grab(l); a.loop = { ...l, count, pace: pace() }; a.role = 'loop'; H = from; V = to; b.role = 'live'; offset = bias = 0; trail = []; shift = opt.matchKey && opt.keep ? M.keyShift(a.song, b.song) : 0; played.add(a.song.uri)
    mix = { from, to, uri: b.song.uri, closed: true, arrived: false, at: performance.now(), step: 'loop', p: 0, x: opt.x, beats: opt.beats }; push(); tell()
  }
  /** Called once Spotify plays the new song: moves it to just before its way in. It stays silent until its beats meet the loop's. */
  function arrived() {
    const b = D[mix.to]; mix.arrived = true; mix.step = 'match'; log(M.STYLES[opt.style]); const t = b.entry ?? M.wayIn(b), lead = Math.min(4, t); mix.seek = Math.max(0, t - lead); if (lab.slow.rate !== b.tempo) lab.setSlow(b.tempo)
    if (mix.seek > 0.5) A.seekTo(Math.round(mix.seek * 1000)); mix.at = performance.now(); mix.open = lead
    const l = D[mix.from].loop, was = l?.count ? l.count * 60 / (l.end - l.start) * (l.pace || 1) : 0, is = (bpmOf(b, t) || 0) * b.tempo, r = M.matchRate(was, is); mix.bpm = is; mix.ratio = r ? M.beatRatio(was, r, is) : 1; mix.rate = opt.sync && r ? r : 1; rate = mix.rate; push(); tell()
  }
  /** Beats of the loop and of the live song right now, each counted from a bar line where one is known. */
  function beatsNow() {
    const lo = H === null ? null : D[H].loop, d = D[V]; if (!lo?.count || !mixer?.looping || !mixer.len || !d.beats.length) return null
    const t = pos(), live = M.beatAt(d.beats, t), dt = (performance.now() - mixer.at) / 1000; if (live === null) return null; return { loop: ((mixer.phase + dt * rate) / mixer.len % 1) * lo.count, live, t }
  }
  function end() { const m = mix; mix = null; over = [null, null]; shift = 0; if (m) { opt.x = m.to ? 1 : -1; if (H === m.from) { const d = D[m.from]; d.loop = null; d.role = d.song ? 'ready' : 'empty'; H = null; rate = 1; lab.deck({ drop: 1 }) } } push(); tell() }
  /** Gives up on a mix without stopping the music. */
  function cancel(why) { if (!mix) return; if (!mix.arrived) { const m = mix; mix = null; over = [null, null]; shift = 0; V = m.from; H = m.from; D[m.to].role = 'ready'; D[m.from].role = 'live'; stopLoop(); push() } else end(); if (why) say(why) }
  const waits = []; function after(test, run, ms = 8000) { waits.push({ test, run, until: performance.now() + ms }) ; pumpWaits() }
  function pumpWaits() { for (const w of waits.splice(0)) { if (w.test()) w.run(); else if (performance.now() < w.until) waits.push(w) } if (waits.length && !on) setTimeout(pumpWaits, 150) }

  /** 25 times a second while the mixer is on. */
  function beat(m) {
    mixer = m; if (dead) return; if (!m) { if (mix || H !== null) { mix && (D[mix.from].role = 'ready'); mix = null; H = null; D[V].loop = null; over = [null, null] } sent = ''; return tell() }
    pumpWaits(); D[V].level = m.live ?? 0; D[1 - V].level = H === null ? 0 : m.loop ?? 0; if (H === V) D[V].level = m.loop ?? 0; missing = !!m.failed
    if (m.refused) { if (mix) cancel('Not enough of this song has been heard yet'); else { D[V].loop = null; H = null; push(); say('Not enough of this song has been heard yet'); tell() } return }
    if ('sure' in m && mix) { const t = performance.now(), l = trail.filter(x => t - x[0] < 3000); if (l.length > 20) { mix.sure = m.sure; if (m.ahead !== null) bias = M.trueUp(bias, m.ahead, l.reduce((s, x) => s + x[1], 0) / l.length, m.sure) } return }
    pulse(); if (mix) step(); else if (opt.auto) automatic(); live()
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
  function pulse() { const t = performance.now(); if (t - gated < 1500 || !D.some(d => d.fx.gate > 0)) return; gated = t; const d = D[V], at = M.beatAt(d.beats, pos()); if (at !== null) lab.deck({ align: (1 - at % 1) * 60 / (bpmOf(d) || 120) / pace() }) }
  /** What has been played here, newest last. Kept on this Mac. */
  const history = store.get('dj:history', []); function log(how) { const s = D[V].song; if (!s || history.at(-1)?.uri === s.uri && Date.now() - history.at(-1).at < 6e5) return; const { segs, ...song } = s; history.push({ ...song, how, at: Date.now() }); if (history.length > 200) history.splice(0, history.length - 200); store.set('dj:history', history) }
  /** Starts the next mix by itself, early enough that Spotify never moves on first. */
  function automatic() {
    const d = D[V], o = D[1 - V]; if (paused() || !d.song?.d || H !== null) return; const left = d.song.d / 1000 - pos()
    if (o.role !== 'ready' || played.has(o.song.uri)) { if (left < 60 && !automatic.asked) { automatic.asked = d.song.uri; const n = api.next?.(played, d.song); if (n) load(1 - V, n) } return } if (automatic.asked !== d.song.uri) automatic.asked = null
    const lead = M.mixLead(bpmOf(d), opt.beats), out = opt.arrange ? M.wayOut(d.parts, d.song.d / 1000, lead) : null; if ((left < lead || out !== null && pos() >= out - 0.2) && pos() > 15) { automatic.asked = null; start() }
  }
  let live = () => {}

  const ev = A._events ?? A.getEvents?.(); ev?.addListener?.('update', follow); lab.onMixer = beat
  const api = {
    D, opt, history, follow, load, unload, loop, reloop, stopLoop, start, end, cancel, power, push,
    get on() { return on }, get live() { return V }, get mix() { return mix }, get loopDeck() { return H }, get mixer() { return mixer }, get rate() { return rate }, get missing() { return missing }, pos, paused, pace, beatsNow, next: null,
    onLive: f => { live = f },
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
    seek(i, t) { if (i === V) { if (H === V) stopLoop(); A.seekTo(Math.max(0, Math.round(t * 1000))) } else { D[i].entry = t; tell() } },
    jump(n) { const d = D[V], at = M.beatAt(d.beats, pos()); if (at === null) return A.seekTo(Math.max(0, Math.round((pos() + n / 2) * 1000))); const k = Math.max(0, Math.min(d.beats.length - 1, Math.floor(at) + n)), f = at % 1, len = (d.beats[k + 1] ?? d.beats[k] + 0.5) - d.beats[k]; api.seek(V, d.beats[k] + f * len) },
    cue(i, n) { const d = D[i], c = d.cues[n]; if (c) return api.seek(i, c.t); const now = i === V ? pos() : d.entry ?? 0, k = d.beats.length ? d.beats.reduce((a, b) => Math.abs(b - now) < Math.abs(a - now) ? b : a) : now; saveCues(d, [...d.cues, { t: k, n: `Cue ${d.cues.length + 1}` }]) },
    uncue(i, n) { const d = D[i]; saveCues(d, d.cues.filter((_, k) => k !== n)) },
    play(i) { if (i === V) return (paused() ? A.resume() : A.pause()).catch(() => {}); start({ cut: true }) },
    stop() { ev?.removeListener?.('update', follow); if (lab.onMixer === beat) lab.onMixer = null; dead = true },
  }
  function saveCues(d, list) { d.cues = list.sort((a, b) => a.t - b.t).slice(0, 8); sig().call('setUser', { key: 'cue:' + d.song.id, value: d.cues.length ? d.cues : null }).catch(() => say('That cue couldn’t be kept')); tell() }
  if (store.get('dj:on', false)) on = true
  follow(); push()
  return api
}
