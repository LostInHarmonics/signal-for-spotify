// Always-on part of Lab: the link to the Signal Audio helper, album colours, and the play log. Needs signal.js.
(async function signalLab() {
  const wait = async f => { for (let i = 0; i < 480; i++) { try { const v = f(); if (v) return v } catch {} await new Promise(r => setTimeout(r, 250)) } }
  const P = await wait(() => Spicetify.Platform?.PlayerAPI?._state && Spicetify.Platform); if (!P) return
  window.__lab?.stop()
  const LOGIC = null /*AUDIO LOGIC*/   // audio-logic.mjs, put here by install.sh
  const KEY = '__KEY__', store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('lab:' + k)) ?? d } catch { return d } }, set: (k, v) => { try { localStorage.setItem('lab:' + k, JSON.stringify(v)) } catch {} } }
  const listeners = new Set(), tell = () => listeners.forEach(f => { try { f() } catch (e) { console.warn('[lab]', e) } })
  const clean = { enabled: false, preamp: 0, bands: [], crossfeed: 0, pitch: 0, auto: false, held: 0, preset: null, full: false }
  const lab = window.__lab = { store, logic: LOGIC, audio: { ...clean, ...store.get('audio', {}), bypass: false }, presets: store.get('presets', []), profiles: store.get('profiles', {}), device: store.get('device', null), perDevice: store.get('perDevice', true), dev: null, health: null, helper: 0, notice: '', keepPitch: true, link: 'off', data: null, palette: [], plays: store.get('plays', []), on: f => (listeners.add(f), () => listeners.delete(f)) }

  // ---- helper link: only while Lab is open or processing is on
  let ws = null, open = false, meters = false, retry = 0, stopped = false, hold = false, graphs = null
  const wanted = () => !stopped && (open || lab.audio.enabled || hold), listening = () => open || lab.audio.enabled, watching = () => open && meters && !document.hidden, playing = () => { const s = P.PlayerAPI._state; return !!s?.item && !s.isPaused }   // the helper only reports while someone can see it, and rests while nothing plays
  const speed = () => +P.PlayerAPI._state?.speed || 1
  const payload = () => { const { enabled, preamp, bands, crossfeed, pitch, bypass } = lab.audio; return { enabled, preamp, bands, crossfeed, bypass: !!bypass, pitch: pitch + (lab.keepPitch ? 0 : 12 * Math.log2(speed())) } }
  const analysis = () => graphs && open && !document.hidden ? { ...graphs, on: true } : { on: false }   // the detailed graphs are only worked out while someone can see them
  const send = o => ws?.readyState === 1 && ws.send(JSON.stringify(o))
  function connect() {
    clearTimeout(retry); if (!wanted() || ws) return
    const s = ws = new WebSocket('ws://127.0.0.1:47613'); lab.link = 'connecting'
    s.onopen = () => { s.send(JSON.stringify({ key: KEY, listen: listening(), watch: watching(), playing: playing(), settings: payload(), analysis: analysis() })) }
    s.onmessage = e => {
      const d = JSON.parse(e.data); lab.link = 'on'
      if (d.ask) { if (d.ask === 'diag') Promise.resolve(lab.diagnose?.()).then(o => o && lab.sendDiag(o)).catch(err => console.warn('[lab] diagnostics', err)); return }
      lab.data = d; lab.helper = d.v ?? 1; lab.dev = d.dev?.uid ? d.dev : null; if (d.health) lab.health = d.health
      if (lab.helper < 2 && !listening()) return s.close()   // an older helper would keep listening just for diagnostics
      if (lab.dev && lab.dev.uid !== lab.device) moved(lab.dev)
      tell()
    }
    s.onclose = () => { if (ws !== s) return; ws = null; lab.link = 'off'; lab.data = lab.health = null; tell(); if (wanted()) retry = setTimeout(connect, 2500) }
  }
  // ---- a new output device: bring its own settings, never louder than before
  const keep = () => { store.set('audio', { ...lab.audio, bypass: false }); store.set('profiles', lab.profiles); store.set('device', lab.device) }
  function moved(dev) {
    const r = LOGIC.switchDevice({ audio: lab.audio, profiles: lab.profiles, device: lab.device, perDevice: lab.perDevice }, dev, lab.data?.fs || dev.fs)
    Object.assign(lab.audio, r.audio); lab.profiles = r.profiles; lab.device = r.device; keep()
    if (r.changed) { send({ settings: payload() }); lab.notice = r.isNew ? `${dev.name} is new here, so it starts without EQ or crossfeed.` : `Switched to your settings for ${dev.name}.` }
  }
  lab.setPerDevice = v => { lab.perDevice = v; store.set('perDevice', v); if (v && lab.dev) { lab.profiles = LOGIC.remember(lab.profiles, lab.dev, lab.audio); keep() } tell() }
  lab.forgetDevice = uid => { const { [uid]: _, ...rest } = lab.profiles; lab.profiles = rest; keep(); tell() }
  lab.setPresets = list => { lab.presets = list; store.set('presets', list); tell() }
  lab.analyze = o => { graphs = o; send({ analysis: analysis() }) }
  const seen = () => send({ watch: watching(), analysis: analysis() }); document.addEventListener('visibilitychange', seen)
  // ---- diagnostics for a local developer tool: `lab.diagnose` returns the snapshot, `lab.keepLink(true)` keeps the line open without any audio
  lab.sendDiag = o => { const t = JSON.stringify({ diag: o }); if (t.length > 2e6) { console.warn('[lab] diagnostics too large to send'); return false } if (ws?.readyState !== 1 || lab.helper < 2) return false; ws.send(t); return true }
  lab.keepLink = v => { hold = v; settle(); send({ listen: listening() }) }
  const settle = () => { if (wanted()) connect(); else if (ws) { const s = ws; ws = null; lab.link = 'off'; lab.data = lab.health = null; s.close() } }
  lab.set = patch => { Object.assign(lab.audio, patch); Object.assign(lab.audio, LOGIC.settle(lab.audio, lab.data?.fs)); if (lab.perDevice && lab.dev) lab.profiles = LOGIC.remember(lab.profiles, lab.dev, lab.audio); keep(); if (ws) send({ settings: payload(), listen: listening() }); settle(); tell() }
  lab.setKeepPitch = v => { lab.keepPitch = v; send({ settings: payload() }); tell() }
  lab.resend = () => send({ settings: payload() })
  /** v: a Lab page is open, so keep measuring. live: that page has meters, so send every reading. */
  lab.show = (v, live = v) => { open = v; meters = live; settle(); send({ listen: listening(), watch: watching(), analysis: analysis() }) }
  lab.reset = () => send({ reset: 1 })

  // ---- album colours
  const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''), lum = c => { const f = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2] }
  const sat = c => { const a = Math.max(...c), b = Math.min(...c); return a ? (a - b) / a : 0 }
  async function colours(item) {
    const src = (item?.images?.at?.(-1)?.url ?? item?.album?.images?.[0]?.url ?? item?.metadata?.image_url ?? '').replace('spotify:image:', 'https://i.scdn.co/image/'); if (!/^https:/.test(src)) return []
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = src; await img.decode()
    const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 48, 48); const d = g.getImageData(0, 0, 48, 48).data, bins = new Map()
    for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 5) << 6 | (d[i + 1] >> 5) << 3 | d[i + 2] >> 5, b = bins.get(k) ?? [0, 0, 0, 0]; b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++; bins.set(k, b) }
    const all = [...bins.values()].map(b => ({ c: [b[0] / b[3], b[1] / b[3], b[2] / b[3]], n: b[3] })).sort((a, b) => b.n * (.3 + sat(b.c)) - a.n * (.3 + sat(a.c))), out = []
    for (const x of all) if (out.length < 6 && out.every(o => Math.hypot(...o.c.map((v, i) => v - x.c[i])) > 48)) out.push(x)
    return out.map(o => ({ hex: hex(o.c), rgb: o.c, share: o.n / 2304 }))
  }
  function tint() { accent(); window.dispatchEvent(new Event('signal:tint')) }     // everything that draws with these colors starts over
  function accent() {
    const st = document.documentElement.style, names = ['--spice-button', '--spice-button-active', '--spice-rgb-button']; names.forEach(n => st.removeProperty(n))
    if (!store.get('tint', false) || !lab.palette.length) return
    const vivid = c => Math.max(...c) - Math.min(...c); let c = [...lab.palette].sort((a, b) => vivid(b.rgb) * (b.share ** .25) - vivid(a.rgb) * (a.share ** .25))[0].rgb.slice()   // strength of color, so near-black never wins
    if (window.__colors) { const h = window.__colors.readable(hex(c)); c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) } else for (let i = 0; i < 30 && lum(c) < .3; i++) c = c.map(v => v + (255 - v) * .1)   // keep it readable on the background
    st.setProperty(names[0], hex(c)); st.setProperty(names[1], hex(c.map(v => window.__colors?.light() ? v * .8 : v + (255 - v) * .25))); st.setProperty(names[2], c.map(Math.round).join(','))
  }
  lab.tint = v => { store.set('tint', v); tint(); tell() }
  window.addEventListener('signal:colors', tint)

  // ---- small database for things too big for localStorage
  const dbp = new Promise((ok, no) => { const r = indexedDB.open('lab', 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('genres') }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }); dbp.catch(e => console.warn('[lab] database', e))
  const req = async (store, mode, f) => { const t = (await dbp).transaction(store, mode).objectStore(store); return new Promise((ok, no) => { const r = f(t); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }) }
  lab.db = { get: (s, k) => req(s, 'readonly', t => t.get(k)), set: (s, k, v) => req(s, 'readwrite', t => t.put(v, k)), keys: s => req(s, 'readonly', t => t.getAllKeys()), all: s => req(s, 'readonly', t => t.getAll()),
    /** Hands over one entry at a time, for stores too big to hold at once. */
    each: async (s, f) => { const t = (await dbp).transaction(s).objectStore(s); return new Promise((ok, no) => { const r = t.openCursor(); r.onerror = () => no(r.error); r.onsuccess = () => { const c = r.result; if (!c) return ok(); f(c.key, c.value); c.continue() } }) } }

  // ---- stats.fm lifetime numbers: read from the public profile once a day while Spotify is open
  const FM = '__STATSFM__', api = `https://api.stats.fm/api/v1/users/${encodeURIComponent(FM)}`, DAILY = 864e5
  lab.fm = { user: FM, busy: false, error: '', data: store.get('fm', null), days: store.get('fmDays', {}) }
  const ask = async path => { const r = await fetch(api + path, { credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw Error(r.status === 404 ? 'stats.fm can’t find that profile' : r.status === 403 ? 'That part of your stats.fm profile is private' : `stats.fm answered ${r.status}`); return (await r.json()).items }
  const ids = x => x.externalIds?.spotify ?? [], mins = ms => Math.round(ms / 6e4)
  lab.syncFm = async () => {
    if (lab.fm.busy || !FM) return; lab.fm.busy = true; lab.fm.error = ''; tell()
    try {
      const q = 'range=lifetime', zone = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)
      const [s, d, g, t] = [await ask(`/streams/stats?${q}`), await ask(`/streams/stats/dates?${q}&timeZone=${zone}`), await ask(`/top/genres?${q}&limit=500`), await ask(`/top/tracks?${q}&limit=500`)], artists = []
      for (let o = 0; o < 10000; o += 500) { let page; try { page = await ask(`/top/artists?${q}&limit=500&offset=${o}`) } catch (e) { if (o) break; throw e } artists.push(...page); if (page.length < 500) break; await new Promise(r => setTimeout(r, 250)) }
      const slim = o => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, [mins(v.durationMs), v.count]]))
      lab.fm.data = { at: Date.now(), min: mins(s.durationMs), plays: s.count, tracks: s.cardinality?.tracks, artists: s.cardinality?.artists, albums: s.cardinality?.albums, years: slim(d.years), months: slim(d.months), hours: slim(d.hours), weekDays: slim(d.weekDays),
        genres: g.map(x => [x.genre.tag, mins(x.playedMs), x.streams]), topArtists: artists.slice(0, 200).map(x => [x.artist.name, mins(x.playedMs), x.streams, ids(x.artist)[0] ?? '']), topTracks: t.slice(0, 200).map(x => [x.track.name, x.track.artists?.[0]?.name ?? '', mins(x.playedMs), x.streams, ids(x.track)[0] ?? '']) }
      const c = new Date(), key = `${c.getFullYear()}-${String(c.getMonth() + 1).padStart(2, '0')}-${String(c.getDate()).padStart(2, '0')}`; lab.fm.days[key] = [lab.fm.data.min, s.count, s.cardinality?.artists, s.cardinality?.tracks]
      for (const k of Object.keys(lab.fm.days).sort().slice(0, -400)) delete lab.fm.days[k]
      store.set('fm', lab.fm.data); store.set('fmDays', lab.fm.days)
      const songs = [...t]; for (let o = 500; o < 10000; o += 500) { let page; try { page = await ask(`/top/tracks?${q}&limit=500&offset=${o}`) } catch { break } songs.push(...page); if (page.length < 500) break; await new Promise(r => setTimeout(r, 250)) }
      await lab.db.set('kv', 'fmTracks', songs.map(x => [ids(x.track), x.track.name, x.track.artists?.[0]?.name ?? '', mins(x.playedMs), x.streams]))
      await lab.db.set('kv', 'fmArtists', artists.flatMap(x => ids(x.artist).map(i => [i, mins(x.playedMs), x.streams]))); knownCache = null; await loadStats(); await lab.recount()
    } catch (e) { lab.fm.error = e?.message === 'Failed to fetch' ? 'Couldn’t reach stats.fm' : String(e?.message ?? e); lab.fm.tried = Date.now(); console.warn('[lab] stats.fm', e) }
    lab.fm.busy = false; tell()
  }

  // ---- lifetime numbers for any song or artist, used all over the app. Each is { min, plays, rank } or undefined.
  let songById = new Map(), songByName = new Map(), artistById = new Map()
  const nameKey = (n, a) => `${n ?? ''}|${a ?? ''}`.toLowerCase()
  async function loadStats() {
    const [t, a] = await Promise.all([lab.db.get('kv', 'fmTracks'), lab.db.get('kv', 'fmArtists')]).catch(() => []), s = new Map(), n = new Map(), r = new Map()
    ;(t ?? []).forEach(([i, name, artist, min, plays], k) => { const v = { min, plays, rank: k + 1 }; i.forEach(x => s.set(x, v)); const key = nameKey(name, artist); if (!n.has(key)) n.set(key, v) })
    ;(a ?? []).forEach(([i, min, plays], k) => r.has(i) || r.set(i, { min, plays, rank: k + 1 }))
    songById = s; songByName = n; artistById = r; tell(); paintSoon()
  }
  lab.song = (uri, name, artist) => songById.get(uri?.split(':')[2]) ?? (name ? songByName.get(nameKey(name, artist)) : undefined)
  lab.artist = uri => artistById.get(uri?.split(':')[2])
  loadStats()

  // ---- show them on Spotify's own pages. Only attributes are set and CSS prints them, so Spotify's own elements are never altered.
  const style = document.createElement('style'); style.id = 'lab-fm'; style.textContent = `
  .main-trackList-rowSectionEnd[data-fm]::before{content:attr(data-fm);color:var(--spice-button);font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;margin-right:8px}
  .main-nowPlayingWidget-nowPlaying[data-fm]::after{content:attr(data-fm);color:var(--spice-subtext);font-size:11px;white-space:nowrap;margin-left:8px;align-self:center}
  [data-fm-head]::after{content:attr(data-fm-head);display:block;color:var(--spice-button);font-size:14px;font-weight:500;line-height:1.5;letter-spacing:0;margin-top:4px;text-shadow:0 0 8px var(--spice-main),0 1px 3px var(--spice-main)}`
  document.getElementById('lab-fm')?.remove(); document.head.append(style)
  const put = (e, k, v) => { if (e && (e.dataset[k] ?? '') !== v) v ? e.dataset[k] = v : delete e.dataset[k] }, count = n => `${n.toLocaleString()} ${n === 1 ? 'play' : 'plays'}`
  const rowUri = row => { const k = Object.keys(row).find(k => k.startsWith('__reactFiber$')); for (let f = row[k], i = 0; f && i < 14; f = f.return, i++) { const p = f.memoizedProps, u = p?.uri ?? p?.track?.uri ?? p?.item?.uri; if (/^spotify:track:/.test(u)) return u } }
  function paintPages() {
    if (document.hidden || stopped || !songById.size) return
    for (const row of document.querySelectorAll('.main-trackList-trackListRow')) { const main = row.querySelector('.main-trackList-rowMainContent'), s = lab.song(rowUri(row), main?.firstElementChild?.textContent, main?.querySelector('a[href^="/artist/"]')?.textContent); put(row.querySelector('.main-trackList-rowSectionEnd'), 'fm', s ? `${s.plays.toLocaleString()}×` : '') }
    const item = P.PlayerAPI._state?.item, s = item && lab.song(item.uri, item.name, item.artists?.[0]?.name); put(document.querySelector('.main-nowPlayingWidget-nowPlaying'), 'fm', s ? count(s.plays) : '')
    const [, type, id] = P.History.location.pathname.split('/'), v = type === 'artist' ? lab.artist(`spotify:artist:${id}`) : type === 'track' ? lab.song(`spotify:track:${id}`) : null, title = document.querySelector('.Root__main-view .main-entityHeader-title, .Root__main-view [data-testid="adaptiveEntityTitle"]')
    for (const e of document.querySelectorAll('[data-fm-head]')) if (e !== title) delete e.dataset.fmHead
    put(title, 'fmHead', v ? `You: ${count(v.plays)} · ${v.min.toLocaleString()} min · your #${v.rank.toLocaleString()} ${type === 'artist' ? 'artist' : 'song'}` : '')
  }
  // Spotify's page tells us when rows appear; several changes in a row are handled once.
  let pageWait = 0; const paintNow = () => { pageWait = 0; try { paintPages() } catch (e) { console.warn('[lab] page stats', e) } }, paintSoon = () => { if (!pageWait && !document.hidden) pageWait = setTimeout(paintNow, 220) }
  const pageWatch = new MutationObserver(paintSoon), hook = () => { pageWatch.disconnect(); for (const e of [document.querySelector('.Root__main-view'), document.querySelector('.Root__now-playing-bar')]) if (e) pageWatch.observe(e, { childList: true, subtree: true }); paintSoon() }, unHistory = P.History.listen?.(() => { paintSoon(); setTimeout(paintSoon, 900) })
  wait(() => document.querySelector('.Root__main-view') && document.querySelector('.Root__now-playing-bar')).then(hook); document.addEventListener('visibilitychange', paintSoon)
  const unlistenPages = () => { pageWatch.disconnect(); unHistory?.(); clearTimeout(pageWait); document.removeEventListener('visibilitychange', paintSoon) }

  // ---- which artists you know: id -> lifetime minutes. Heard at least twice on stats.fm, or liked, or in Spotify's recent plays.
  let knownCache = null
  lab.known = () => knownCache ??= (async () => {
    const m = new Map(), id = u => u?.split(':')[2], add = t => { for (const a of t?.artists ?? []) { const i = id(a?.uri); if (i && !m.has(i)) m.set(i, 0) } }
    for (const [i, min, n] of await lab.db.get('kv', 'fmArtists').catch(() => null) ?? []) if (n >= 2) m.set(i, min)
    try { const h = await P.PlayHistoryAPI.getContents(); (h.items ?? h).forEach(add) } catch {}
    for (const p of lab.plays) { const i = id(p[4]); if (i && !m.has(i)) m.set(i, 0) }
    try { for (let o = 0; o < 60000; o += 2000) { const i = (await P.LibraryAPI.getTracks({ offset: o, limit: 2000 }))?.items ?? []; i.forEach(add); if (i.length < 2000) break } } catch (e) { console.warn('[lab] liked songs', e) }
    return m
  })()
  /** A genre's artists are kept as one string of 22-character ids. Returns [known, total, checked at, lifetime minutes]. */
  lab.score = (packed, known) => { let n = 0, min = 0; const total = packed.length / 22; for (let i = 0; i < packed.length; i += 22) { const v = known.get(packed.slice(i, i + 22)); if (v !== undefined) { n++; min += v } } return [n, total, Math.round(Date.now() / 1000), min] }
  lab.recount = async () => { const known = await lab.known(), heat = {}; let n = 0; await lab.db.each('genres', (k, packed) => { n++; heat[k] = lab.score(packed, known) }); if (!n) return 0; try { localStorage.setItem('everynoise:heat', JSON.stringify(heat)) } catch {} window.dispatchEvent(new Event('lab:recount')); return n }
  const daily = () => { if (FM && navigator.onLine !== false && Date.now() - (lab.fm.data?.at ?? 0) > DAILY && Date.now() - (lab.fm.tried ?? 0) > 36e5) lab.syncFm() }
  const dayTimer = setInterval(daily, 6e5), firstDay = setTimeout(daily, 15000)

  // ---- play log: one line per track heard for 30 s, newest last, kept on this Mac. Spotify says when something changes; a single alarm is set for the 30-second mark.
  let uri = null, heard = 0, since = 0, left = 0, logged = false, alarm = 0, rate = 1, was = null
  const record = () => { const item = P.PlayerAPI._state?.item; if (logged || !item || item.uri !== uri) return; logged = true; const a = item.artists?.[0]; lab.plays.push([Math.round(Date.now() / 1000), item.uri, item.name ?? item.metadata?.title ?? '', a?.name ?? item.metadata?.artist_name ?? '', a?.uri ?? item.metadata?.artist_uri ?? '']); if (lab.plays.length > 4000) lab.plays.splice(0, 200); store.set('plays', lab.plays); tell() }
  async function changed() {
    const s = P.PlayerAPI._state, item = s?.item, now = Date.now(), on = !!item && !s.isPaused && !s.isBuffering
    if (since) { heard += Math.min(now - since, left + 1500); since = 0 }
    clearTimeout(alarm)
    if (playing() !== was) { was = playing(); send({ playing: was }) }
    if (speed() !== rate) { rate = speed(); if (!lab.keepPitch) lab.resend() }
    const fresh = item?.uri !== uri, first = uri === null
    if (fresh) { uri = item?.uri; heard = 0; logged = false }
    if (on) { since = now; left = Math.max(0, (+s.duration || 6e5) - (+s.positionAsOfTimestamp || 0)) / speed(); if (!logged) alarm = setTimeout(() => { heard += Math.min(Date.now() - since, left + 1500); since = Date.now(); heard >= 29900 ? record() : changed() }, Math.max(50, 30000 - heard)) }
    if (!fresh) return
    if (!first) lab.reset(); tell(); paintSoon()
    try { const p = await colours(item); if (uri === item?.uri) { lab.palette = p; tint(); tell() } } catch { lab.palette = []; tint() }
  }
  const events = P.PlayerAPI._events ?? P.PlayerAPI.getEvents?.(); events?.addListener('update', changed); changed()
  lab.stop = () => { stopped = true; document.removeEventListener('visibilitychange', seen); window.removeEventListener('signal:colors', tint); events?.removeListener('update', changed); clearTimeout(alarm); clearInterval(dayTimer); unlistenPages(); style.remove(); clearTimeout(firstDay); clearTimeout(retry); ws?.close(); listeners.clear() }
  settle()
})()
