import { createState } from './state.mjs'
import { createRpc } from './rpc.mjs'
import { createSpotify } from './spotify.mjs'
import { createScan } from './scan.mjs'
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
  const errors = new Ring(60), listeners = new Map(), timers = new Set()
  const on = (event, f) => { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(f); return () => listeners.get(event).delete(f) }, tell = (event, data) => { for (const f of [...listeners.get(event) ?? []]) try { f(data) } catch (e) { note('listener', e) } }
  const note = (where, e) => errors.push({ at: Date.now(), where, ...redact({ code: e?.code, message: String(e?.message ?? e), stack: e?.stack }) })
  const later = (f, ms) => { const t = setTimeout(() => { timers.delete(t); f() }, ms); timers.add(t) }

  let url = null
  const rpc = createRpc({ spawn: () => { url ??= URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })); return new Worker(url, { name: 'signal-engine' }) }, onEvent: tell })
  const call = async (method, params, options) => { try { return await rpc.call(method, params, options) } catch (e) { if (e?.code !== 'cancelled') note('engine.' + method, e); throw e } }
  const spotify = createSpotify(P), scan = createScan({ analysis: spotify.analysis, call, tell: s => tell('scan', s) })

  /** The genre map lives in the Every Noise tab's script. Read it once per version and hand it to the engine. */
  async function shareGenres() {
    const text = await (await fetch('spicetify-routes-everynoise.js')).text(), a = text.indexOf('EN_DATA = '), b = text.indexOf('];\n', a)
    if (a < 0 || b < 0) return false
    const raw = text.slice(a + 10, b + 1), stamp = `${raw.length}:${raw.slice(0, 60).length}:${[...raw.slice(0, 4000)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}`
    if (await call('genresStamp') !== stamp) await call('setGenres', { rows: JSON.parse(raw), stamp })
    return true
  }
  const user = () => window.__lab?.fm?.user || state.get('statsfm') || null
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
  /** Once a day, and without waking the engine to find out: the time of the last check is remembered here. */
  let due = 0
  const daily = () => { clearTimeout(due); const left = (state.get('checked') ?? 0) + 864e5 - Date.now(); if (left > 0) { due = setTimeout(daily, Math.min(left + 1000, 6 * 36e5)); return } if (!state.get('safe') && state.get('flags').daily && navigator.onLine !== false) prepare().then(() => topUp()).catch(() => {}); due = setTimeout(daily, 36e5) }
  /** The first time a page needs the engine: make sure it has the genre map and the plays logged since last time. */
  let ready = null
  const prepare = () => ready ??= shareGenres().catch(e => { note('genres', e) }).then(() => window.__lab?.plays?.length ? call('addLog', { plays: window.__lab.plays }) : null).catch(e => { ready = null; note('prepare', e) })
  later(daily, 40000)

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
  window.__sig = { version: VERSION, state, call, on, spotify, scan, topUp, prepare, hold: rpc.hold, shareGenres, diagnostics, note, errors, user, worker: rpc.info, restart: rpc.close, stop() { clearTimeout(due); for (const t of timers) clearTimeout(t); rpc.close(); if (url) URL.revokeObjectURL(url); removeEventListener('signal:diagnostics', share); removeEventListener('error', onError); removeEventListener('unhandledrejection', onError); listeners.clear() } }
  dispatchEvent(new Event('signal:engine'))
}
