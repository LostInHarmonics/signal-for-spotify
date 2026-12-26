// SIGNAL for Spicetify: signal path, loudness waveform, A/B loop, command palette, listening log.
// Uses Spotify's own Platform APIs directly because parts of Spicetify.Player are missing on Spotify 1.3.14.
// Everything it records stays in this app's localStorage.
// Startup repair. Spicetify 2.46 scans Spotify 1.3.14's code while it is still loading. When the scan trips, Spicetify never sends its "webpackLoaded" signal,
// and every custom tab waits for that signal on a page that says "Loading". So: if Spotify is up but the signal hasn't come, fill in what the scan missed and send it.
// That is enough for tabs that only need React. Others (Constellation, Library, Data Porter) also need parts that only a complete scan provides, and stay blank without them.
// So the page is reloaded (at most twice; music keeps playing) when such parts are missing, or when Spotify itself says "Something went wrong". If that doesn't help, the tabs are started with what there is.
;(function startup() {
  const KEY = 'signal:reloads', tries = +sessionStorage.getItem(KEY) || 0, main = () => document.querySelector('.Root__main-view')?.textContent ?? ''
  const tabs = () => document.querySelectorAll('.main-globalNav-link-icon').length > 1 || document.querySelectorAll('#sig-tabs button').length > 2   // tabs in the library column (signal-layout.js) work even when the top bar missed them
  const again = () => { clearInterval(t); sessionStorage.setItem(KEY, tries + 1); location.reload() }, lost = S => ['ReactDOM', 'Locale', 'CosmosAsync'].filter(k => !S[k])
  let waited = 0, good = 0, then = performance.now(), ready = false, asked = false; const t = setInterval(() => {
    const now = performance.now(), dt = now - then; then = now
    if (document.hidden) return; waited += Math.min(dt, 1100) // loading stalls while the window is covered
    const S = window.Spicetify, wl = S?.Events?.webpackLoaded; if (wl && !asked) { asked = true; wl.on(() => { ready = true }) }
    if (!ready && wl && waited > 1800 && S.React && S.Platform?.History) {
      if (lost(S).length && tries < 2) { if (waited > 3000) { console.warn('[signal] Spicetify did not finish its scan; starting over'); again() } return }
      const el = (type, props, key) => { const { children, ...rest } = props ?? {}; if (key !== undefined) rest.key = key; return Array.isArray(children) ? S.React.createElement(type, rest, ...children) : children === undefined ? S.React.createElement(type, rest) : S.React.createElement(type, rest, children) }
      S.ReactJSX ??= { jsx: el, jsxs: el, Fragment: S.React.Fragment }; window.__signalRepaired = true; console.warn('[signal] Spicetify did not finish its scan; starting the custom tabs anyway'); wl.fire(); ready = true
    }
    const text = main(), broken = text.length < 400 && /Something went wrong/.test(text)
    good = ready && !broken && tabs() && text.length > 100 ? good + 1 : 0
    if (good >= 8) { clearInterval(t); sessionStorage.removeItem(KEY) }
    else if (broken || waited >= 6000 && !tabs() && document.querySelector('.Root__main-view') && S?.Config?.custom_apps?.length) { if (tries < 2) again(); else { clearInterval(t); sessionStorage.removeItem(KEY); console.warn('[signal] Spotify did not start cleanly') } }
    else if (waited > 30000) clearInterval(t)
  }, 250)
})()
;(async function signal() {
  const until = async f => { for (let i = 0; i < 240; i++) { try { const v = f(); if (v) return v } catch {} await new Promise(r => setTimeout(r, 250)) } }
  const P = await until(() => Spicetify.Platform?.PlayerAPI?._state && Spicetify.Platform)
  if (!P || !document.body) return console.error('[signal] Spotify player API not found; mod not started')
  if (window.__signal) window.__signal.stop()

  // ---------- helpers
  const h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag)
    for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v)
    e.append(...kids.flat().filter(k => k != null && k !== false)); return e
  }
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('signal:' + k)) ?? d } catch { return d } }, set: (k, v) => { try { localStorage.setItem('signal:' + k, JSON.stringify(v)) } catch {} } }
  const quiet = async (f, d = null) => { try { return await f() } catch { return d } }
  const clock = ms => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
  const span = ms => { const m = Math.floor(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min` }
  const state = () => P.PlayerAPI._state ?? {}
  const duration = () => +state().duration || +state().item?.metadata?.duration || 0
  const pace = () => window.__lab?.pace?.() ?? 1     // below 1 while a song is slowed down
  const position = () => { const slow = window.__lab?.heard?.(); if (slow != null) return slow; const s = state(); const p = (+s.positionAsOfTimestamp || 0) + (s.isPaused || s.isBuffering ? 0 : (Date.now() - +s.timestamp) * (+s.speed || 1)); return Math.min(Math.max(p, 0), duration() || p) }
  const seek = ms => P.PlayerAPI.seekTo(Math.round(Math.min(Math.max(ms, 0), Math.max(duration() - 500, 0))))

  // ---------- signal path
  const LEVEL = { 1: ['LOW', '24 kbps'], 2: ['NORMAL', '96 kbps'], 3: ['HIGH', '160 kbps'], 4: ['VERY HIGH', '320 kbps'], 5: ['LOSSLESS', '16-bit FLAC'], 6: ['LOSSLESS', '24-bit FLAC'] }
  const SET = P.SettingsAPI, EQ = P.EqualizerAPI
  const STAGES = [
    { id: 'norm', name: 'Volume normalization', why: 'Changes each track’s level. Turning it off can make loud tracks louder.', s: SET?.quality?.normalizeVolume },
    { id: 'eq', name: 'Equalizer', why: 'Alters frequency balance.', s: EQ?.enabledValue && { getValue: () => EQ.enabledValue.getValue(), setValue: v => EQ.setEnabledState(v) } },
    { id: 'xfade', name: 'Crossfade', why: 'Overlaps the end and start of tracks.', s: SET?.playback?.audioCrossfade },
    { id: 'mix', name: 'Automix', why: 'Blends transitions in some playlists.', s: SET?.playback?.autoMix },
    { id: 'mono', name: 'Mono audio', why: 'Folds left and right together.', s: SET?.playback?.monoAudio },
  ].filter(x => x.s?.getValue && x.s?.setValue)
  let path = { stages: {}, volume: null, device: null }
  async function readPath() {
    const stages = {}
    await Promise.all(STAGES.map(async x => stages[x.id] = await quiet(() => x.s.getValue())))
    const devices = await quiet(() => P.AudioOutputDevicesAPI.getDevices(), [])
    path = { stages, volume: await quiet(() => P.PlaybackAPI.getVolume()), device: devices?.find(d => d.isDefaultDevice) ?? null,
      flat: (await quiet(() => EQ.getFilters(), []))?.every?.(f => !f.gain) ?? false }
  }
  function verdict() {
    const q = state().playbackQuality ?? {}, notes = []
    if (q.targetBitrateLevel > q.bitrateLevel && q.bitrateLevel) notes.push('Playing below your chosen quality')
    if (q.isResampled || (q.playingSampleRateHz && q.hardwareSampleRateHz && q.playingSampleRateHz !== q.hardwareSampleRateHz)) notes.push(`Output runs at ${q.hardwareSampleRateHz / 1000} kHz, so this ${q.playingSampleRateHz / 1000} kHz track is converted`)
    for (const x of STAGES) if (path.stages[x.id] && !(x.id === 'eq' && path.flat)) notes.push(`${x.name} is on`)
    if (path.volume != null && path.volume < .995) notes.push(`Spotify volume is ${Math.round(path.volume * 100)}%, below full scale`)
    if (path.device?.transportType === 'bluetooth') notes.push('Bluetooth compresses audio again, so lossless doesn’t reach the headphones intact')
    return notes
  }
  function sourceText(short) {
    const q = state().playbackQuality ?? {}
    if (state().item?.uri?.startsWith('spotify:local')) return short ? 'LOCAL' : 'Local file'
    const [name, detail] = LEVEL[q.bitrateLevel] ?? ['—', '']
    const live = q.playingBitDepth && q.playingSampleRateHz ? `${q.playingBitDepth}/${+(q.playingSampleRateHz / 1000).toFixed(1)}` : ''
    if (short) return q.bitrateLevel >= 5 ? (live || (q.bitrateLevel === 6 ? 'FLAC 24' : 'FLAC 16')) : detail.replace(' kbps', 'k') || '—'
    return live ? `${name} · ${q.playingBitDepth}-bit / ${q.playingSampleRateHz / 1000} kHz` : detail ? `${name} · ${detail}` : 'Unknown'
  }
  async function cleanPath() {
    const before = {}
    for (const x of STAGES) if (path.stages[x.id]) before[x.id] = true
    if (!Object.keys(before).length) return toast('Nothing to switch off')
    store.set('before-clean', before)
    for (const x of STAGES) if (before[x.id]) await quiet(() => x.s.setValue(false))
    await refresh(); toast('Processing switched off')
  }
  async function restorePath() {
    const before = store.get('before-clean', {})
    for (const x of STAGES) if (before[x.id]) await quiet(() => x.s.setValue(true))
    localStorage.removeItem('signal:before-clean'); await refresh(); toast('Previous processing restored')
  }

  // ---------- track analysis
  const KEYS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], cache = new Map()
  let facts = null
  async function analyse(uri) {
    if (!uri?.startsWith('spotify:track:')) return null
    if (cache.has(uri)) return cache.get(uri)
    const r = await quiet(() => P.RequestBuilder.build().withHost('https://spclient.wg.spotify.com/audio-attributes/v1').withPath(`/audio-analysis/${uri.split(':')[2]}`).withQueryParameters({ format: 'json' }).send())
    const a = r?.body
    if (!a?.track || !a.segments?.length) return null
    const { key, mode, tempo, loudness, time_signature: ts } = a.track, segs = a.segments, total = a.track.duration || segs.at(-1).start + segs.at(-1).duration
    const mid = segs.filter(s => s.start > total * .03 && s.start < total * .97).map(s => s.loudness_max).sort((x, y) => x - y)
    const at = p => mid[Math.min(mid.length - 1, Math.floor(p * mid.length))]
    const slim = new Float32Array(segs.length * 3); segs.forEach((s, i) => slim.set([s.start, s.duration, s.loudness_max], i * 3))     // the full answer is hundreds of KB a song
    const f = { segs: slim, total, tempo, loudness, ts, range: mid.length ? at(.95) - at(.1) : null,
      key: key >= 0 ? `${KEYS[key]} ${mode ? 'major' : 'minor'}` : '—', camelot: key >= 0 ? `${((mode ? key : (key + 3) % 12) * 7 + 7) % 12 + 1}${mode ? 'B' : 'A'}` : '' }
    cache.set(uri, f); if (cache.size > 40) cache.delete(cache.keys().next().value)
    return f
  }
  function bins(f, n) {
    const out = new Float32Array(n).fill(-60)
    for (let k = 0; k < f.segs.length; k += 3) for (let i = Math.floor(f.segs[k] / f.total * n), e = Math.min(n - 1, Math.floor((f.segs[k] + f.segs[k + 1]) / f.total * n)); i <= e; i++) out[i] = Math.max(out[i], f.segs[k + 2])
    const top = Math.max(...out)
    return out.map(d => Math.max(.06, 10 ** ((d - top) / 26)))
  }

  // ---------- waveform over the native progress bar (which stays underneath and keeps handling clicks)
  const canvas = h('canvas', { id: 'sig-wave', 'aria-hidden': 'true' })
  let shape = null, shapeKey = '', painted = '', drawn = -1
  function paint() {
    const host = document.querySelector('[data-testid="playback-progressbar"]')
    const on = store.get('wave', true) && !!facts && !!host
    if (document.body.classList.contains('sig-wave-on') !== on) document.body.classList.toggle('sig-wave-on', on)
    if (!on) { if (canvas.isConnected) canvas.remove(); return }
    if (canvas.parentNode !== host) host.append(canvas)
    const w = host.clientWidth, ht = 28, dpr = devicePixelRatio || 1, n = Math.floor(w / 3)
    if (n < 10) return
    const k = `${state().item?.uri}|${n}`
    if (k !== shapeKey) { shape = bins(facts, n); shapeKey = k }
    const d = duration() || 1, head = position() / d * n, sig = `${k}|${w}|${loop.a}|${loop.b}|${dpr}|${document.body.className.length}`, now = Math.min(n - 1, Math.floor(head)), same = sig === painted
    if (same && now === drawn) return
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = ht * dpr }
    const g = canvas.getContext('2d'), css = getComputedStyle(document.documentElement)
    const hot = window.__colors?.wave(g, w) ?? (css.getPropertyValue('--spice-button').trim() || '#3dd6cb'), cold = css.getPropertyValue('--spice-misc').trim() || '#39444c'
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    // While a song simply plays, only the bars it has just passed are drawn again.
    const lo = same ? Math.min(drawn, now) : 0, hi = same ? Math.max(drawn, now) : n - 1; painted = sig; drawn = now
    if (same) g.clearRect(lo * 3 - .5, 0, (hi - lo + 1) * 3, ht); else g.clearRect(0, 0, w, ht)
    let inkNow = null; const a = loop.a == null ? null : loop.a / d * n, b = loop.b == null ? null : loop.b / d * n
    for (let i = lo; i <= hi; i++) {
      const y = Math.max(2, shape[i] * ht)
      g.globalAlpha = a != null && (i < a || (b != null && i > b)) ? .35 : 1
      const ink = i <= now ? hot : cold; if (ink !== inkNow) g.fillStyle = inkNow = ink; g.fillRect(i * 3, (ht - y) / 2, 2, y)
    }
    g.globalAlpha = 1; g.fillStyle = css.getPropertyValue('--spice-warn').trim() || '#ffb24a'
    for (const m of [a, b]) if (m != null) g.fillRect(Math.min(m * 3, w - 2), 0, 2, ht)
  }

  // ---------- A/B loop
  const loop = { a: null, b: null }
  function mark(which) {
    const t = position()
    if (which === 'a') { loop.a = t; if (loop.b != null && loop.b <= t + 500) loop.b = null; toast(`Loop start ${clock(t)}`) }
    else if (loop.a == null || t <= loop.a + 500) return toast('Set the loop start first, then mark a later end')
    else { loop.b = t; toast(`Looping ${clock(loop.a)} to ${clock(t)}`); seek(loop.a) }
    draw(); follow()
  }
  function unloop(say = true) { const had = loop.a != null; loop.a = loop.b = null; if (say && had) toast('Loop cleared'); draw(); follow() }

  // ---------- listening log (local only)
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const log = store.get('log', {}); let heard = 0, counted = false, dirty = false
  let from = null      // when the current stretch of listening began, or null while nothing plays
  /** Adds the time listened since the last call. Called when something changes, not on a clock. A stretch can't be longer than what was left of the song, so a sleeping Mac is never counted. */
  function account() {
    const s = state(), now = Date.now(), on = !!s.item && !s.isPaused && !s.isBuffering, then = from
    from = on ? { at: now, left: Math.max(0, duration() - position()) / ((+s.speed || 1) * pace()), item: s.item } : null
    if (then) add(Math.min(now - then.at, then.left + 1500), then.item)
  }
  function add(ms, item) {
    if (!(ms > 0)) return
    const s = { item }, day = log[today()] ??= { ms: 0, tracks: 0, artists: {} }, who = s.item.metadata?.artist_name ?? s.item.artists?.[0]?.name
    day.ms += ms; heard += ms; dirty = true
    if (who) day.artists[who] = (day.artists[who] ?? 0) + ms
    if (!counted && heard >= 30000) { counted = true; day.tracks++ }
  }
  function save() { if (!dirty) return; dirty = false; const days = Object.keys(log).sort(); while (days.length > 180) delete log[days.shift()]; store.set('log', log) }
  function summary() {
    account()
    const d = log[today()] ?? { ms: 0, tracks: 0, artists: {} }, week = Object.keys(log).filter(k => Date.now() - new Date(k + 'T12:00') < 6.6 * 864e5).reduce((s, k) => s + log[k].ms, 0)
    return { d, week, top: Object.entries(d.artists).sort((a, b) => b[1] - a[1])[0]?.[0] }
  }

  // ---------- UI
  const style = h('style', { id: 'sig-style', textContent: `
  #sig-wave{position:absolute;left:0;top:50%;width:100%;height:28px;transform:translateY(-50%);pointer-events:none}
  .sig-wave-on [data-testid="playback-progressbar"]{position:relative;height:28px;display:flex;align-items:center}
  .sig-wave-on [data-testid="playback-progressbar"] [data-testid="progress-bar"]{opacity:0;width:100%}
  .sig-on [data-testid="context-item-info-quality"]{display:none}
  .sig-focus .Root__nav-bar,.sig-focus .Root__right-sidebar{display:none!important}
  .sig-focus .Root__main-view{grid-column:1/-1!important}
  #sig-chip{display:flex;align-items:center;gap:7px;min-height:26px;padding:0 9px;margin-right:6px;background:none;border:1px solid rgba(var(--spice-rgb-text),.2);border-radius:var(--sig-r-s,8px);color:var(--spice-text);font:500 12px ui-monospace,"SF Mono",Menlo,monospace;white-space:nowrap;cursor:pointer}
  #sig-chip:hover,#sig-chip[aria-expanded=true]{border-color:var(--spice-button)}
  #sig-chip i{width:6px;height:6px;background:var(--spice-button)} #sig-chip.alt i{background:var(--spice-warn,#ffb24a)}
  #sig-panel,#sig-palette{position:fixed;z-index:9000;background:var(--spice-main-elevated,#10141a);border:1px solid rgba(var(--spice-rgb-text),.2);border-radius:var(--sig-r-s,8px);color:var(--spice-text);font-size:14px;line-height:1.4;box-shadow:var(--sig-shadow)}
  #sig-panel{right:12px;bottom:104px;width:340px;max-width:calc(100vw - 24px);max-height:calc(100vh - 190px);overflow:auto}
  #sig-panel section{padding:14px 16px;border-top:1px solid rgba(var(--spice-rgb-text),.09)} #sig-panel section:first-child{border:0}
  #sig-panel h3{margin:0 0 8px;font-size:14px;font-weight:600}
  .sig-row{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:26px} .sig-row>span:first-child{color:var(--spice-subtext)}
  .sig-row b{font:500 13px ui-monospace,"SF Mono",Menlo,monospace;text-align:right}
  .sig-notes{margin:8px 0 0;padding:0;list-style:none;color:var(--spice-warn,#ffb24a);font-size:13px} .sig-notes li{padding:2px 0} .sig-ok{color:var(--spice-button);font-size:13px;margin:8px 0 0}
  .sig-btn{background:none;border:1px solid rgba(var(--spice-rgb-text),.25);border-radius:var(--sig-r-s,8px);color:var(--spice-text);font-size:13px;padding:5px 10px;cursor:pointer} .sig-btn:hover{border-color:var(--spice-button)} .sig-btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
  .sig-sw{width:30px;height:16px;padding:2px;border:0;border-radius:var(--sig-r-s,8px);background:var(--spice-misc);cursor:pointer;flex:none} .sig-sw::after{content:"";display:block;width:12px;height:12px;background:var(--spice-text);transition:transform .12s} .sig-sw[aria-checked=true]{background:var(--spice-warn,#ffb24a)} .sig-sw[aria-checked=true]::after{transform:translateX(14px);background:var(--spice-main)}
  #sig-chip:focus-visible,.sig-btn:focus-visible,.sig-sw:focus-visible{outline:2px solid var(--spice-button);outline-offset:2px}
  #sig-palette{left:50%;top:14vh;width:560px;max-width:calc(100vw - 40px);transform:translateX(-50%)}
  #sig-palette input{width:100%;box-sizing:border-box;min-height:48px;padding:0 16px;background:none;border:0;border-bottom:1px solid rgba(var(--spice-rgb-text),.12);outline:0;color:var(--spice-text);font-size:16px}
  #sig-palette ul{margin:0;padding:6px;list-style:none;max-height:46vh;overflow:auto} #sig-palette li{display:flex;justify-content:space-between;gap:16px;padding:8px 10px;cursor:pointer}
  #sig-palette li span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap} #sig-palette li span:last-child{color:var(--spice-subtext);font-size:13px;flex:none}
  #sig-palette li[aria-selected=true]{background:var(--spice-highlight-elevated,#1b232c);box-shadow:inset 2px 0 var(--spice-button)}
  #sig-toast{position:fixed;inset:auto auto 112px 50%;margin:0;transform:translateX(-50%);z-index:9100;padding:8px 14px;background:var(--spice-main-elevated,#10141a);border:1px solid var(--spice-button);border-radius:var(--sig-r-s,8px);color:var(--spice-text);font-size:14px;pointer-events:none}
  @media (prefers-reduced-motion:reduce){.sig-sw::after{transition:none}}` })
  document.head.append(style); document.body.classList.add('sig-on')

  let toastTimer
  function toast(text) { document.getElementById('sig-toast')?.remove(); clearTimeout(toastTimer); document.body.append(h('div', { id: 'sig-toast', role: 'status', textContent: text })); toastTimer = setTimeout(() => document.getElementById('sig-toast')?.remove(), 2200) }

  const chip = h('button', { id: 'sig-chip', type: 'button', title: 'Song info and Spotify’s sound (I)', 'aria-expanded': 'false', onclick: () => togglePanel() }, h('i'), h('span'))
  let chipSaid = ''
  function mountChip() {
    const bar = document.querySelector('.main-nowPlayingBar-extraControls') ?? document.querySelector('[data-testid="volume-bar"]')?.parentElement
    if (bar && chip.parentNode !== bar) bar.prepend(chip)
    const text = sourceText(true), altered = verdict().length > 0, label = `Quality: ${sourceText()}. ${altered ? 'Altered' : 'Clean'}`
    if (chipSaid === text + label) return       // writing the same thing again would make the browser recheck the whole page's styles
    chipSaid = text + label; chip.lastChild.textContent = text; chip.classList.toggle('alt', altered); chip.setAttribute('aria-label', label)
  }

  // Lifetime numbers from stats.fm, kept by signal-lab.js
  function lifetime() {
    const L = window.__lab, i = state().item, a = i?.artists?.[0], n = v => v.toLocaleString(), s = i && L?.song?.(i.uri, i.name, a?.name), r = a && L?.artist?.(a.uri), all = L?.fm?.data
    return [s && row('This song, lifetime', `${n(s.plays)} plays · ${n(s.min)} min`), r && row('This artist, lifetime', `${n(r.plays)} plays · #${n(r.rank)}`), all && row('Lifetime total', `${n(all.min)} min`)]
  }
  const row = (k, v) => h('div', { className: 'sig-row' }, h('span', {}, k), typeof v === 'string' ? h('b', {}, v) : v)
  let panel = null
  function togglePanel(open = !panel) {
    clearInterval(panelTimer); if (open) panelTimer = setInterval(() => { if (!document.hidden) refresh() }, 4000)
    if (!open) { panel?.remove(); panel = null } else if (!panel) { panel = h('div', { id: 'sig-panel', role: 'dialog', 'aria-label': 'Song info and Spotify’s sound' }); document.body.append(panel); draw(); refresh() }
    chip.setAttribute('aria-expanded', String(!!panel))
  }
  function draw() {
    if (!panel) return
    const focus = panel.contains(document.activeElement) ? document.activeElement.dataset.k : null, notes = verdict(), top = panel.scrollTop, { d, week, top: artist } = summary()
    const btn = (k, text, fn) => { const b = h('button', { className: 'sig-btn', type: 'button', onclick: fn }, text); b.dataset.k = k; return b }
    panel.replaceChildren(
      h('section', {}, h('h3', {}, 'What Spotify does to the sound'), row('Source', sourceText()),
        STAGES.map(x => { const on = !!path.stages[x.id], b = h('button', { className: 'sig-sw', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': x.name, title: x.why, onclick: async () => { await quiet(() => x.s.setValue(!on)); await refresh() } }); b.dataset.k = x.id; const r = row(x.id === 'eq' && on && path.flat ? 'Equalizer (flat)' : x.name, b); r.title = x.why; return r }),
        row('Volume', path.volume == null ? '—' : `${Math.round(path.volume * 100)}%`), row('Output', path.device?.name ?? '—'),
        notes.length ? h('ul', { className: 'sig-notes' }, notes.map(n => h('li', {}, n))) : h('p', { className: 'sig-ok' }, 'Spotify leaves the sound as it is'),
        h('div', { className: 'sig-btns' }, STAGES.some(x => path.stages[x.id]) && btn('clean', 'Switch all off', cleanPath), store.get('before-clean') && btn('restore', 'Restore', restorePath), window.__space && btn('path', 'Whole signal path', () => { togglePanel(false); window.__space.open('lab', 'path') }))),
      h('section', {}, h('h3', {}, 'Track'), facts ? [row('Tempo', `${facts.tempo.toFixed(1)} BPM · ${facts.ts}/4`), row('Key', `${facts.key} · ${facts.camelot}`), row('Average loudness', `${facts.loudness.toFixed(1)} dB`), row('Loudness spread', facts.range == null ? '—' : `${facts.range.toFixed(1)} dB`)] : h('span', { style: 'color:var(--spice-subtext)' }, 'No analysis available for this item')),
      h('section', {}, h('h3', {}, 'A/B loop'), row('Range', loop.a == null ? 'Off' : `${clock(loop.a)} – ${loop.b == null ? '…' : clock(loop.b)}`), h('div', { className: 'sig-btns' }, btn('a', 'Set start  [', () => mark('a')), btn('b', 'Set end  ]', () => mark('b')), loop.a != null && btn('x', 'Clear  \\', () => unloop()))),
      h('section', {}, h('h3', {}, 'Listening'), row('Today', `${span(d.ms)} · ${d.tracks} tracks`), row('Last 7 days', span(week)), artist && row('Most played today', artist), lifetime(), window.__layout && h('div', { className: 'sig-btns' }, btn('custom', 'Customize', () => window.__layout.toggle(true)))))
    panel.scrollTop = top; if (focus) panel.querySelector(`[data-k="${focus}"]`)?.focus()
  }
  async function refresh() { await readPath(); mountChip(); draw() }

  // ---------- command palette
  const go = uri => { const [, type, id] = uri?.split(':') ?? []; if (id) P.History.push(`/${type}/${id}`) }
  const meta = () => state().item?.metadata ?? {}
  const COMMANDS = [
    ['Song info and Spotify’s sound', 'Audio', () => togglePanel()], ['Switch Spotify’s sound changes off', 'Audio', cleanPath], ['Restore Spotify’s sound changes', 'Audio', restorePath],
    ['Set loop start', 'Loop', () => mark('a')], ['Set loop end', 'Loop', () => mark('b')], ['Clear loop', 'Loop', () => unloop()], ['Back 5 seconds', 'Play', () => seek(position() - 5000)], ['Ahead 5 seconds', 'Play', () => seek(position() + 5000)],
    ['Customize', 'View', () => window.__layout?.toggle(true)], ['Switch light or dark', 'Colors', () => { const C = window.__colors; C.set({ mode: C.light() ? 'dark' : 'light' }) }], ...(window.__colors?.list ?? []).map(p => [`Colors: ${p.name}`, 'Colors', () => window.__colors.set({ scheme: p.id })]), ['Toggle focus view', 'View', () => focusView()], ['Toggle waveform', 'View', () => { store.set('wave', !store.get('wave', true)); follow() }],
    ['Go to this album', 'Track', () => go(meta().album_uri)], ['Go to this artist', 'Track', () => go(meta().artist_uri)],
    ['Copy track link', 'Track', async () => { const [, t, id] = state().item?.uri?.split(':') ?? []; await P.ClipboardAPI.copy(`https://open.spotify.com/${t}/${id}`); toast('Link copied') }],
    ['Open Liked Songs', 'Go', () => P.History.push('/collection/tracks')], ['Open queue', 'Go', () => P.History.push('/queue')], ['Open audio settings', 'Go', () => P.History.push('/preferences')],
  ]
  // Workspaces and plugins add their own. Every command can have a key; yours win over the ones that come with it.
  const added = new Map(), HOTKEYS = { 'Song info and Spotify’s sound': 'i', 'Set loop start': '[', 'Set loop end': ']', 'Clear loop': '\\', 'Back 5 seconds': ',', 'Ahead 5 seconds': '.', 'Toggle focus view': 'z' }
  const everything = () => [...COMMANDS, ...[...added.values()].flat()], keyOf = name => (store.get('keys', {})[name] ?? HOTKEYS[name] ?? everything().find(c => c[0] === name)?.[3] ?? '')
  const commands = {
    all: () => everything().map(([name, hint, run]) => ({ name, hint, run, key: keyOf(name) })), key: keyOf,
    /** list: [[name, group, run, key?]]. Returns a function that takes them out again. */
    add(owner, list) { added.set(owner, list); return () => added.delete(owner) },
    /** One key belongs to one command: whoever had it before loses it. null goes back to the original key. */
    setKey(name, key) { const k = { ...store.get('keys', {}) }; if (key === null) delete k[name]; else { if (key) for (const c of everything()) if (c[0] !== name && keyOf(c[0]) === key) k[c[0]] = ''; k[name] = key } store.set('keys', k) },
  }
  /** Opens a Music DNA page, whether or not that tab is already showing. */
  function openDna(page, args) { if (P.History.location?.pathname === '/dna') return dispatchEvent(new CustomEvent('signal:go', { detail: { page, args } })); window.__dnaGo = { page, args }; P.History.push('/dna') }
  function focusView() { const on = document.body.classList.toggle('sig-focus'); store.set('focus', on) }
  const flat = (items, out = []) => { for (const i of items ?? []) i.type === 'folder' ? flat(i.items, out) : i.uri && i.name && out.push(i); return out }
  function score(name, q) { const n = name.toLowerCase(), i = n.indexOf(q); if (i === 0) return 3; if (i > 0) return n[i - 1] === ' ' ? 2.5 : 2; let k = 0; for (const c of n) if (c === q[k]) k++; return k === q.length && q.length > 2 ? 1 : 0 }
  let palette = null
  async function togglePalette(open = !palette) {
    if (!open) { palette?.remove(); palette = null; return }
    if (palette) return
    const list = h('ul', { role: 'listbox', id: 'sig-list' }), input = h('input', { type: 'text', placeholder: 'Jump to a playlist, artist or song, or run a command', 'aria-label': 'Command palette', 'aria-controls': 'sig-list', spellcheck: false })
    const me = palette = h('div', { id: 'sig-palette', role: 'dialog', 'aria-label': 'Command palette' }, input, list)
    document.body.append(me); input.focus()
    let entries = commands.all().map(({ name, hint, run, key }) => ({ name, hint: key ? `${hint} · ${key.toUpperCase()}` : hint, run })), shown = [], at = 0, found = []
    const run = (e, play) => { togglePalette(false); if (play && e.uri) P.PlayerAPI.play({ uri: e.uri }, {}, {}); else Promise.resolve(e.run()).catch(() => toast('That didn’t work')) }
    const render = () => {
      const q = input.value.trim().toLowerCase()
      shown = q ? entries.map(e => [score(e.name, q), e]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1]).slice(0, 30).concat(found) : entries.slice(0, 40)
      if (q) shown.push({ name: `Search Spotify for “${input.value.trim()}”`, hint: 'Search', run: () => P.History.push(`/search/${encodeURIComponent(input.value.trim())}`) })
      at = Math.min(at, shown.length - 1)
      list.replaceChildren(...shown.map((e, i) => h('li', { role: 'option', 'aria-selected': String(i === at), onclick: ev => run(e, ev.shiftKey) }, h('span', {}, e.name), h('span', {}, e.hint))))
      list.children[at]?.scrollIntoView({ block: 'nearest' })
    }
    // Your whole history, searched by the music engine once you pause typing
    let asked = 0; const deeper = () => { const q = input.value.trim(), me2 = ++asked; if (q.length < 2 || !window.__sig?.state) return; setTimeout(async () => { if (me2 !== asked || palette !== me) return; const l = await quiet(() => window.__sig.call('search', { q, limit: 6 }), []); if (me2 !== asked || palette !== me) return; const have = new Set(entries.map(e => e.uri).filter(Boolean)); found = l.map(x => { const uri = x.kind !== 'genre' && x.id ? `spotify:${x.kind === 'song' ? 'track' : x.kind}:${x.id}` : null; return { name: x.kind === 'song' ? `${x.n} · ${x.a ?? ''}` : x.n, hint: x.kind === 'genre' ? 'Genre' : `${x.kind[0].toUpperCase()}${x.kind.slice(1)} · ${(x.plays ?? 0).toLocaleString()} plays`, uri, run: () => x.kind === 'genre' ? openDna('genres', { slug: x.slug }) : uri ? go(uri) : P.History.push(`/search/${encodeURIComponent(x.n)}`) } }).filter(e => !e.uri || !have.has(e.uri)); render() }, 160) }
    input.addEventListener('input', () => { at = 0; found = []; render(); deeper() })
    input.addEventListener('keydown', e => {
      e.stopPropagation()
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length; render() }
      else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (shown[at]) run(shown[at], e.shiftKey) }
      else if (e.key === 'Escape') togglePalette(false)
    })
    me.addEventListener('focusout', e => { if (!me.contains(e.relatedTarget)) setTimeout(() => { if (palette === me && !me.contains(document.activeElement)) togglePalette(false) }, 150) })
    render()
    const root = await quiet(() => P.RootlistAPI.getContents())
    if (palette !== me) return
    const D = window.__lab?.fm?.data, n = v => v.toLocaleString()
    entries = [...entries, ...flat(root?.items).map(p => ({ name: p.name, hint: 'Playlist', uri: p.uri, run: () => go(p.uri) })),
      ...(D?.topArtists ?? []).filter(a => a[3]).map(([name, , plays, id]) => ({ name, hint: `Artist · ${n(plays)} plays`, uri: `spotify:artist:${id}`, run: () => go(`spotify:artist:${id}`) })),
      ...(D?.topTracks ?? []).filter(t => t[4]).map(([name, a, , plays, id]) => ({ name: `${name} · ${a}`, hint: `Song · ${n(plays)} plays`, uri: `spotify:track:${id}`, run: () => go(`spotify:track:${id}`) }))]; render()
  }

  // ---------- keys: single letters only when nothing is being typed
  function onKey(e) {
    if (e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'j') { e.preventDefault(); e.stopPropagation(); return togglePalette() }
    const t = e.target
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName) && t.type !== 'range') return
    if (e.key === 'Escape' && panel) { togglePanel(false); return }
    if (e.key.length !== 1 || e.repeat && !/^[,.]$/.test(e.key)) return; const k = e.key.toLowerCase(), act = everything().find(c => keyOf(c[0]) === k)
    if (act) { e.preventDefault(); e.stopPropagation(); Promise.resolve(act[2]()).catch(() => toast('That didn’t work')) }
  }
  window.addEventListener('keydown', onKey, true)
  const recolor = () => { painted = ''; follow() }; window.addEventListener('signal:colors', recolor); window.addEventListener('signal:tint', recolor)

  // ---------- following the player. Spotify announces changes; between them one timer waits for the next waveform bar or the end of a loop.
  let uri = null, tick = 0, panelTimer = 0, slow = 0, barWait = 0
  async function changed(next) {
    uri = next; heard = 0; counted = false; facts = null; unloop(false); painted = ''; draw(); refresh()
    const f = await analyse(next); if (uri === next) { facts = f; draw(); follow() }
  }
  function follow() {
    clearTimeout(tick); const s = state(), on = !!s.item && !s.isPaused && !s.isBuffering, rate = (+s.speed || 1) * pace(), waits = []
    if (on && loop.b != null) { const left = (loop.b - position()) / rate; if (left <= 0) seek(loop.a); waits.push(left <= 0 ? 700 : left) }
    if (!document.hidden) { paint(); if (on && canvas.isConnected && shape) { const d = duration() || 1, n = shape.length, head = position() / d * n; waits.push((Math.floor(head) + 1 - head) / n * d / rate + 8) } }
    if (waits.length) tick = setTimeout(follow, Math.max(30, Math.min(...waits)))
  }
  function onPlayer() { const s = state(); account(); if (s.item?.uri !== uri) changed(s.item?.uri); else follow(); if (!document.hidden) mountChip(); save() }
  const events = P.PlayerAPI._events ?? P.PlayerAPI.getEvents?.(); events?.addListener('update', onPlayer)
  // The chip and waveform live inside Spotify's bar, which is sometimes rebuilt.
  const bar = await until(() => document.querySelector('.Root__now-playing-bar')), barWatch = new MutationObserver(() => { if (chip.isConnected && (canvas.isConnected || !facts || !store.get('wave', true))) return; if (!barWait) barWait = setTimeout(() => { barWait = 0; if (document.hidden) return; mountChip(); follow() }, 200) }), barSize = new ResizeObserver(() => follow())
  if (bar) { barWatch.observe(bar, { childList: true, subtree: true }); barSize.observe(bar) }
  /** Volume, device and Spotify's own sound settings have no announcement here, so they are read when you look: on focus, every 4 s with the panel open, otherwise every 30 s while the window is visible. */
  function watchPath() { clearInterval(slow); slow = document.hidden ? 0 : setInterval(refresh, 30000) }
  const onView = () => { account(); save(); watchPath(); if (!document.hidden) refresh(); follow() }, onFocus = () => refresh()     // hidden: follow() only keeps a loop going
  document.addEventListener('visibilitychange', onView); window.addEventListener('focus', onFocus); window.addEventListener('signal:wave', follow); navigator.mediaDevices?.addEventListener?.('devicechange', onFocus); watchPath()
  const onLeave = () => { account(); save() }; window.addEventListener('beforeunload', onLeave)
  if (store.get('focus', false)) document.body.classList.add('sig-focus')
  window.__signal = { settings: () => { readPath(); return { volume: path.volume, normalize: !!path.stages.norm, crossfade: !!path.stages.xfade, automix: !!path.stages.mix, eq: !!path.stages.eq && !path.flat, rate: +state().playbackQuality?.playingSampleRateHz || null } }, commands, toast, loop, position, summary, facts: () => facts, path: () => path, verdict, togglePanel, togglePalette, bins,
    stop() { clearTimeout(tick); clearTimeout(barWait); clearInterval(slow); clearInterval(panelTimer); events?.removeListener('update', onPlayer); barWatch.disconnect(); barSize.disconnect(); onLeave(); document.removeEventListener('visibilitychange', onView); window.removeEventListener('focus', onFocus); window.removeEventListener('signal:wave', follow); navigator.mediaDevices?.removeEventListener?.('devicechange', onFocus); window.removeEventListener('signal:colors', recolor); window.removeEventListener('signal:tint', recolor); window.removeEventListener('keydown', onKey, true); window.removeEventListener('beforeunload', onLeave); togglePanel(false); togglePalette(false); for (const e of [style, chip, canvas]) e.remove(); document.body.classList.remove('sig-on', 'sig-wave-on', 'sig-focus') } }
  await refresh(); onPlayer()
})()
