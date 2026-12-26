import { createState } from './state.mjs'
import { createRecovery } from './recover.mjs'
import { examineHere } from './needs.mjs'
import { createRpc } from './rpc.mjs'
import { createSpotify } from './spotify.mjs'
import { createScan } from './scan.mjs'
import { createPasses } from './passes.mjs'
import { createSamples } from './samples.mjs'
import { careFor, createTasks, stillVideos } from './care.mjs'
import { Ring, redact, findProblems, DIAG_VERSION } from '../core/diag.mjs'

/**
 * Always loaded, almost always asleep. Holds the shared state, starts the worker when a page needs it, keeps the history topped up once a day,
 * and answers diagnostics. Pages reach it as window.__sig.
 */
const WORKER = '__WORKER_CODE__', VERSION = '__VERSION__'
export async function startService() {
  const wait = async f => { for (let i = 0; i < 480; i++) { try { const v = f(); if (v) return v } catch { /* not ready yet */ } await new Promise(r => setTimeout(r, 250)) } }
  const P = await wait(() => Spicetify.Platform?.PlayerAPI?._state && Spicetify.Platform)
  if (!P) return console.error('[signal] Spotify did not finish loading; the music engine is off')
  window.__sig?.stop()

  const state = createState({ storage: localStorage, defaults: { period: { kind: 'lifetime' }, credit: 'split', method: 'equal', compact: false, calm: false, flags: { daily: true, diagnostics: false }, safe: false, page: 'dna' } })
  const recovery = createRecovery({ storage: localStorage }), boot = recovery.begin(); if (boot.safe) state.set('safe', true)
  const errors = new Ring(60), listeners = new Map(), timers = new Set()
  const on = (event, f) => { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(f); return () => listeners.get(event).delete(f) }, tell = (event, data) => { for (const f of [...listeners.get(event) ?? []]) try { f(data) } catch (e) { note('listener', e) } }
  const note = (where, e) => errors.push({ at: Date.now(), where, ...redact({ code: e?.code, message: String(e?.message ?? e), stack: e?.stack }) })
  const later = (f, ms) => { const t = setTimeout(() => { timers.delete(t); f() }, ms); timers.add(t) }

  let url = null
  const rpc = createRpc({ spawn: () => { url ??= URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })); return new Worker(url, { name: 'signal-engine' }) }, idleMs: () => care.lean ? 15e3 : 45e3, onEvent: tell })
  const call = async (method, params, options) => { try { return await rpc.call(method, params, options) } catch (e) { if (e?.code !== 'cancelled') note('engine.' + method, e); throw e } }
  const spotify = createSpotify(P), scan = createScan({ analysis: spotify.analysis, call, tell: s => tell('scan', s) })
  const player = P.PlayerAPI, events = player._events ?? player.getEvents?.(), pos = () => { const s = player._state; return (+s?.positionAsOfTimestamp || 0) + (s?.isPaused || s?.isBuffering ? 0 : Date.now() - +s?.timestamp) }
  /** Which parts of songs are heard. Not while a song is slowed down or mixed, because then Spotify's position isn't what you hear. */
  const passes = createPasses({ read: () => { const s = player._state; return s?.item && { uri: s.item.uri, position: pos(), duration: +s.duration || 0, paused: !!(s.isPaused || s.isBuffering), speed: +s.speed || 1, normal: !(window.__lab?.slow?.rate < 1) && !window.__lab?.desk?.on } }, load: () => state.get('passes'), save: l => state.set('passes', l.length ? l : undefined) }), follow = () => { try { passes.follow() } catch (e) { note('passes', e) } }
  events?.addListener?.('update', follow); follow(); const givePasses = async () => { const l = passes.take(); if (l.length) try { await call('putPasses', { list: l }) } catch (e) { passes.put(l); throw e } }, samples = createSamples()

  /** The genre map lives in the Every Noise tab's script. Read it once per version and hand it to the engine. */
  async function shareGenres() {
    const text = await (await fetch('spicetify-routes-everynoise.js')).text(), a = text.indexOf('EN_DATA = '), b = text.indexOf('];\n', a)
    if (a < 0 || b < 0) return false
    const raw = text.slice(a + 10, b + 1), stamp = `${raw.length}:${raw.slice(0, 60).length}:${[...raw.slice(0, 4000)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}`
    if (await call('genresStamp') !== stamp) await call('setGenres', { rows: JSON.parse(raw), stamp })
    return true
  }
  const user = () => window.__lab?.fm?.user || state.get('statsfm') || null
  // ---------- after a crash, or a new Spotify
  const parts = () => examineHere({ P, w: window, q: x => document.querySelector(x) }), version = () => String(P.version ?? navigator.userAgent.match(/Spotify\/([\d.]+)/)?.[1] ?? '')
  const say = t => window.__signal?.toast?.(t); addEventListener('pagehide', recovery.end)
  later(() => { recovery.steady(); const v = version(), was = state.get('spotify'), gone = parts().filter(x => !x.ok); for (const x of gone) note('spotify.missing', Error(`${x.name}: ${x.affects}`)); if (was && was !== v) say(gone.length ? `Spotify was updated, and ${gone.length === 1 ? 'one part' : gone.length + ' parts'} Signal uses can’t be found. See System.` : 'Spotify was updated. Everything Signal uses is still there.'); if (v && was !== v) state.set('spotify', v) }, 6e4)
  if (boot.safe) later(() => say('Signal didn’t get going three times in a row, so safe mode is on. System > Settings copies can go back to earlier settings.'), 6e3)
  /** Newest plays: this Mac's log at once, stats.fm if a day has passed (or when asked). Only after a first full import. */
  async function topUp(force = false) {
    const s = await call('status')
    if (window.__lab?.plays?.length) await call('addLog', { plays: window.__lab.plays })
    state.set('checked', Date.now())
    if (!user() || !s.statsfm && !force) return s
    if (force || Date.now() - s.statsfm.at > 864e5) await call('sync', { user: user() })
    return s
  }
  on('job', j => { if (j.type === 'history' && j.state === 'done') call('details').catch(() => {}); if (j.state === 'failed') note('job.' + j.type, j.error) })
  // ---------- power, memory and jobs that run by themselves
  let web = null, moved = Date.now(); const touch = () => { moved = Date.now() }; for (const t of ['pointerdown', 'keydown', 'wheel']) addEventListener(t, touch, { passive: true, capture: true })
  const power = () => window.__lab?.power ?? (web ? { low: false, hot: false, battery: { on: !web.charging, level: Math.round(web.level * 100) } } : {})
  // Only silent, looping pictures beside the song are held, never a music video or a podcast. A new one announces itself, so nothing is watched.
  const held = new Set(), pictures = v => v?.tagName === 'VIDEO' && v.loop && v.muted && !!v.closest('.main-nowPlayingView-container'), standing = () => stillVideos(state.get('videos') ?? 'auto', care)
  function videos() { if (standing()) document.querySelectorAll('video').forEach(v => { if (pictures(v) && !v.paused) { held.add(v); v.pause() } }); else { for (const v of held) if (v.isConnected) v.play().catch(() => {}); held.clear() } }
  const began = e => { if (pictures(e.target) && standing()) { held.add(e.target); e.target.pause() } }; document.addEventListener('playing', began, true); state.on('videos', () => videos())
  let care = careFor(); function updateCare() { const c = careFor({ mode: state.get('care') ?? 'auto', small: (navigator.hardwareConcurrency || 8) <= 4, away, ...power() }), k = JSON.stringify(c); if (k === JSON.stringify(care) && window.__signalCare) return; care = window.__signalCare = c; document.documentElement.classList.toggle('sig-light-duty', c.step > 0); window.__lab?.setEase?.(c.ease); videos(); tell('care', c); dispatchEvent(new Event('signal:care')); tasks?.plan() }
  // A window that is visible but not in use for half a minute gets by with fewer pictures a second
  let away = false, leaving = 0; const gone = () => { clearTimeout(leaving); leaving = setTimeout(() => { away = true; updateCare() }, 3e4) }, back = () => { clearTimeout(leaving); if (away) { away = false; updateCare() } }; addEventListener('blur', gone); addEventListener('focus', back); if (!document.hasFocus()) gone()
  navigator.getBattery?.().then(b => { web = b; for (const n of ['chargingchange', 'levelchange']) b.addEventListener(n, updateCare); updateCare() }).catch(() => {}); addEventListener('signal:power', updateCare); state.on('care', updateCare)
  /** macOS is short of memory: give back everything that can be made again. */
  const slim = async () => { dispatchEvent(new Event('signal:slim')); if (rpc.info().alive) await call('slim').catch(() => {}) }, onMemory = e => { note('memory', { message: `macOS asked for memory (${e.detail})` }); slim(); if (e.detail === 'critical') scan.stop() }; addEventListener('signal:memory', onMemory)
  const tasks = createTasks({ load: () => state.get('tasks'), save: k => state.set('tasks', k), note, tell: () => tell('tasks'), ok: k => state.get('safe') ? false : k === 'online' ? navigator.onLine !== false : k === 'power' ? care.background : k === 'idle' ? Date.now() - moved > 12e4 && scan.status().state !== 'running' : true, list: [
    { id: 'history', name: 'Newest plays', about: 'Adds what you played since the last check, from this Mac and stats.fm', every: 864e5, needs: { online: true }, on: state.get('flags').daily !== false, run: async () => { await prepare(); await topUp(); return 'History is up to date' } },
    { id: 'measure', name: 'Tempo, key and mood', about: 'Reads Spotify’s measurements for up to 500 more of your most played songs', every: 864e5, needs: { online: true, power: true, idle: true }, run: async () => { await prepare(); const { missing } = await call('sound', { limit: 500 }), found = []; if (!missing.length) return 'Every song that can be measured is'; await spotify.audio(missing, { found: (id, v) => found.push([id, v]) }); if (found.length) await call('putAudio', { found }); return `${found.length} songs measured` } },
    { id: 'sounds', name: 'How songs sound', about: 'Analyses 60 more songs, with their sections, for finding similar ones', every: 6 * 36e5, needs: { online: true, power: true, idle: true }, on: false, run: async () => { await prepare(); await scan.start({ source: 'top', limit: 60 + await call('sectionStatus'), sections: true }); const s = scan.status(); if (s.state === 'failed') throw Error(s.note); return `${s.done - s.none - s.failed} songs analysed` } },
    { id: 'tidy', name: 'Tidy up', about: 'Hands over what this page noted while the engine slept, and frees memory', every: 864e5, needs: { idle: true }, run: async () => { await givePasses(); await window.__lab?.flushHeard?.(); await slim(); return 'Done' } },
  ] })
  /** The first time a page needs the engine: make sure it has the genre map and the plays logged since last time. */
  let ready = null
  const prepare = () => ready ??= shareGenres().catch(e => { note('genres', e) }).then(() => window.__lab?.plays?.length ? call('addLog', { plays: window.__lab.plays }) : null).then(givePasses).catch(e => { ready = null; note('prepare', e) })
  later(() => { updateCare(); tasks.plan() }, 40000)

  async function diagnostics() {
    const engine = await call('diagnostics').catch(e => ({ error: e.message })), mem = performance.memory, frames = window.__sigFrames?.()
    const snap = { kind: 'signal-diagnostics', version: DIAG_VERSION, made: new Date().toISOString(), app: { version: VERSION, spotify: Spicetify.Platform.version ?? navigator.userAgent.match(/Spotify\/([\d.]+)/)?.[1] ?? null, spicetify: Spicetify.Config?.version ?? null, extensions: Spicetify.Config?.extensions ?? null, apps: Spicetify.Config?.custom_apps ?? null }, uptimeMs: Math.round(performance.now()), page: P.History.location.pathname.split('/')[1] || 'home', view: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio, visible: document.visibilityState }, state: { ...state.snapshot(), statsfm: undefined }, worker: rpc.info(), engine: { ...engine, jobs: undefined, network: undefined }, jobs: engine.jobs ?? [], network: engine.network ?? null, spotify: spotify.stats, memory: mem ? { usedMb: mem.usedJSHeapSize / 1048576, totalMb: mem.totalJSHeapSize / 1048576, limitMb: mem.jsHeapSizeLimit / 1048576 } : null, perf: frames ?? null, dom: { nodes: document.getElementsByTagName('*').length, listeners: { state: state.count(), events: [...listeners.values()].reduce((s, x) => s + x.size, 0) } }, audio: window.__lab ? { link: window.__lab.link, processing: window.__lab.audio?.enabled ?? null, data: window.__lab.data ? Object.keys(window.__lab.data) : null } : null, genreScan: window.__enScan ? { on: window.__enScan.on, done: window.__enScan.done } : null, errors: errors.items }
    const clean = redact(snap, { depth: 7 }); clean.problems = findProblems(clean); return clean
  }

  /** Off unless you switch it on in the Console: the Signal Audio helper may then ask for a snapshot on behalf of a tool on this Mac that holds its key. */
  const share = () => { const L = window.__lab, yes = !!state.get('flags').diagnostics; if (!L?.keepLink) return; L.diagnose = yes ? () => diagnostics() : null; if (yes || L.shared) L.keepLink(yes); L.shared = yes }
  addEventListener('signal:diagnostics', share); later(share, 4000)

  const onError = e => { const f = e.filename ?? e.reason?.stack ?? ''; if (/signal|lab|dna|everynoise/i.test(f)) note('window', e.error ?? e.reason ?? e.message) }
  addEventListener('error', onError); addEventListener('unhandledrejection', onError)
  window.__sig = { version: VERSION, state, recovery, parts, call, on, spotify, scan, samples, givePasses, tasks, care: () => care, slim, topUp, prepare, hold: rpc.hold, shareGenres, diagnostics, note, errors, user, worker: rpc.info, restart: rpc.close, stop() { removeEventListener('pagehide', recovery.end); events?.removeListener?.('update', follow); passes.close(); tasks.stop(); removeEventListener('signal:power', updateCare); removeEventListener('signal:memory', onMemory); document.removeEventListener('playing', began, true); for (const v of held) if (v.isConnected) v.play().catch(() => {}); removeEventListener('blur', gone); removeEventListener('focus', back); clearTimeout(leaving); for (const t of ['pointerdown', 'keydown', 'wheel']) removeEventListener(t, touch, { capture: true }); for (const t of timers) clearTimeout(t); rpc.close(); if (url) URL.revokeObjectURL(url); removeEventListener('signal:diagnostics', share); removeEventListener('error', onError); removeEventListener('unhandledrejection', onError); listeners.clear() } }
  dispatchEvent(new Event('signal:engine'))
}
