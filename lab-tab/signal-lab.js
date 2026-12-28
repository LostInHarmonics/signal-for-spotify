// Always-on part of Lab: the link to the Signal Audio helper, album colours, and the play log. Needs signal.js.
(async function signalLab() {
  const wait = async f => { for (let i = 0; i < 480; i++) { try { const v = f(); if (v) return v } catch {} await new Promise(r => setTimeout(r, 250)) } }
  const P = await wait(() => Spicetify.Platform?.PlayerAPI?._state && Spicetify.Platform); if (!P) return
  window.__lab?.stop()
  const LOGIC = null /*AUDIO LOGIC*/   // audio-logic.mjs, put here by install.sh
  const KEY = '__KEY__', store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('lab:' + k)) ?? d } catch { return d } }, set: (k, v) => { try { localStorage.setItem('lab:' + k, JSON.stringify(v)) } catch {} } }
  const listeners = new Set(), tell = frame => listeners.forEach(f => { try { f(frame === true) } catch (e) { console.warn('[lab]', e) } })
  const clean = { enabled: false, preamp: 0, bands: [], crossfeed: 0, pitch: 0, auto: false, held: 0, preset: null, full: false, formant: false }
  const lab = window.__lab = { fingerprint: false /*FINGERPRINT*/, store, logic: LOGIC, audio: { ...clean, ...store.get('audio', {}), bypass: false }, presets: store.get('presets', []), profiles: store.get('profiles', {}), device: store.get('device', null), perDevice: store.get('perDevice', true), dev: null, health: null, helper: 0, notice: '', keepPitch: true, slow: { rate: 1, keep: store.get('slowKeep', true), on: false, failed: '' }, desk: { on: false }, mixer: null, studio: { ...LOGIC.STUDIO, ...store.get('studio', {}), bypass: false }, craft: { lag: 0 }, master: LOGIC.cleanMaster(store.get('master', {})), match: store.get('match', false), mini: store.get('mini', false), discord: { on: false, id: '', details: '{song}', state: '{artist}', text: '{album}', cover: true, time: true, link: false, ...store.get('discord', {}) }, presence: 'off', power: null, costs: null, measured: null, testing: false, recalled: null, hearing: store.get('hearing', false), link: 'off', data: null, palette: [], plays: store.get('plays', []), on: f => (listeners.add(f), () => listeners.delete(f)) }

  // ---- helper link: only while Lab is open or processing is on
  let ws = null, open = false, meters = false, retry = 0, stopped = false, hold = false, graphs = null
  const wanted = () => !stopped && (open || lab.audio.enabled || hold || lab.slow.rate < 1 || lab.desk.on || lab.studio.on || lab.master.on || lab.match || lab.hearing || lab.mini || lab.discord.on || costly), listening = () => open || lab.audio.enabled || lab.slow.rate < 1 || lab.desk.on || lab.studio.on || lab.master.on || lab.hearing, watching = () => open && meters && (!document.hidden || !!window.__space?.floating()), playing = () => { const s = P.PlayerAPI._state; return !!s?.item && !s.isPaused }   // the helper only reports while someone can see it, and rests while nothing plays
  const speed = () => +P.PlayerAPI._state?.speed || 1
  const payload = () => { const { enabled, preamp, bands, crossfeed, pitch, bypass, formant } = lab.audio; return { enabled, preamp, bands, crossfeed, formant: !!formant, bypass: !!bypass, pitch: pitch + (lab.keepPitch ? 0 : 12 * Math.log2(speed())) } }
  const analysis = () => graphs && open && !document.hidden ? { ...graphs, on: true } : { on: false }   // the detailed graphs are only worked out while someone can see them
  const send = o => ws?.readyState === 1 && ws.send(JSON.stringify(o))
  function connect() {
    clearTimeout(retry); if (!wanted() || ws) return
    const s = ws = new WebSocket('ws://127.0.0.1:47613'); lab.link = 'connecting'
    s.onopen = () => { s.send(JSON.stringify({ key: KEY, listen: listening(), watch: watching(), playing: playing(), settings: payload(), analysis: analysis(), slow: { rate: lab.slow.rate, keep: lab.slow.keep }, desk: lab.desk, studio: lab.studio, master: LOGIC.masterPayload(lab.master), pace: lab.portion, match: { on: lab.match, rate: musicRate() }, hear: lab.hearing, ease: easing, every: every(), vitals: costly })); sendRoom(); if (cueNow) send({ cue: cueNow }); told1 = ''; share(true) }
    s.onmessage = e => {
      const d = JSON.parse(e.data); lab.link = 'on'
      if (d.ask) { if (d.ask === 'diag') Promise.resolve(lab.diagnose?.()).then(o => o && lab.sendDiag(o)).catch(err => console.warn('[lab] diagnostics', err)); return }
      if (d.slow) return onSlow(d.slow)
      if (d.hear) return onHeard(d.hear)
      if (d.studio) { lab.craft = d.studio; tell(); window.dispatchEvent(new Event('signal:wave')); return }
      if (d.outputs || d.cue) return lab.onExtra?.(d)
      if (d.vitals) { lab.costs = d.vitals; return lab.onCosts?.(d.vitals) }
      if (d.power) { lab.power = d.power; lab.presence = d.presence ?? lab.presence; dispatchEvent(new Event('signal:power')); return tell() }
      if (d.presence) { lab.presence = d.presence; return tell() }
      if (d.memory) { dispatchEvent(new CustomEvent('signal:memory', { detail: d.memory })); return }
      if (d.do) return lab.onRemote?.(d)
      if (d.bench) { lab.measured = { ...d.bench, at: Date.now() }; lab.testing = false; return tell() }
      if (d.desk) { lab.mixer = { ...d.desk, at: performance.now() }; lab.onMixer?.(lab.mixer); return }
      lab.data = d; lab.helper = d.v ?? 1; lab.dev = d.dev?.uid ? d.dev : null; if (d.health) lab.health = d.health
      if (lab.helper < 2 && !listening()) return s.close()   // an older helper would keep listening just for diagnostics
      if (lab.dev && lab.dev.uid !== lab.device) moved(lab.dev)
      tell(!!d.spec)      // true: only a new reading, nothing you set has changed
    }
    s.onclose = () => { if (ws !== s) return; ws = null; lab.link = 'off'; lab.data = lab.health = null; lab.mixer = null; lab.craft = { lag: 0 }; lab.onMixer?.(null); if (lab.slow.on) lab.setSlow(1); tell(); if (wanted()) retry = setTimeout(connect, 2500) }
  }
  // ---- slower songs. Spotify keeps playing at normal speed and Signal Audio plays what it hears more slowly, so Spotify gets ahead; now and then it is moved back here.
  const raw = () => { const s = P.PlayerAPI._state; return (+s?.positionAsOfTimestamp || 0) + (s?.isPaused || s?.isBuffering ? 0 : Date.now() - +s?.timestamp) }, length = () => +P.PlayerAPI._state?.duration || 0, isSong = () => /^spotify:(track|local)/.test(P.PlayerAPI._state?.item?.uri ?? 'spotify:track')
  const place = { pos: 0, at: 0, rate: 1, paused: false }; let behind = 0, mine = 0, sent = 0, faded = false, seen1 = null
  const anchor = pos => Object.assign(place, { pos, at: Date.now(), rate: lab.slow.rate, paused: !playing() }), slowing = () => lab.slow.rate < 1 && lab.slow.on
  /** Where the listener is in the song (ms), or null when that is simply where Spotify is. */
  lab.heard = () => { const lag = lab.studio.on ? (lab.craft.lag ?? 0) * 1000 : 0; return slowing() ? Math.max(0, LOGIC.heardAt(place, Date.now(), length() || Infinity) - lag * lab.slow.rate) : lag > 100 ? Math.max(0, raw() - lag) : null }
  lab.pace = () => slowing() && isSong() ? lab.slow.rate : 1
  const goTo = ms => { mine = Date.now(); sent = Math.max(0, Math.round(ms)); return P.PlayerAPI.seekTo(sent) }
  function onSlow(d) {
    const was = lab.slow.on; lab.slow.on = d.on && d.rate < 1; lab.slow.failed = d.failed ? `${d.failed}, ${d.code}` : ''
    if (d.on) lab.slow.joins = { exact: d.exact, byTime: d.guessed, alike: d.alike, gaps: d.gaps }
    if (lab.slow.rate >= 1) return
    if (d.fresh && was && behind > 500) { goTo(lab.heard()); behind = 0; return }        // the waiting seconds were lost with the old output device: take Spotify back to them
    if (!d.waiting && Date.now() - mine > 700) { behind = d.behind; anchor(raw() - behind) }
    if (d.ask && playing() && Date.now() - mine > 2000 && LOGIC.canGoBack(raw(), d.ask, faded)) { send({ moved: d.ask }); goTo(raw() - d.ask * 1000) }
    if (was !== lab.slow.on || lab.slow.failed) { tell(); window.dispatchEvent(new Event('signal:wave')) }
  }
  lab.setSlow = v => {
    v = isSong() ? Math.min(1, Math.max(.5, +v || 1)) : 1; const from = lab.slow.rate, at = slowing() ? LOGIC.heardAt(place, Date.now(), length() || Infinity) : null; if (v === from) return
    lab.slow.rate = v; send({ listen: listening(), playing: playing(), slow: { rate: v, keep: lab.slow.keep } }); if (at !== null) anchor(at)
    if (v === 1) { lab.slow.on = false; if (at > 0 && behind > 300 && isSong()) goTo(at); behind = 0 }
    settle(); tell(); window.dispatchEvent(new Event('signal:wave'))
  }
  lab.setSlowKeep = v => { lab.slow.keep = v; store.set('slowKeep', v); if (lab.slow.rate < 1) send({ slow: { rate: lab.slow.rate, keep: v } }); tell() }
  // ---- the DJ mixer (audio-helper/desk.swift). `setDesk` sends all settings; `deck` asks for something once: { grab, ago }, { skip } or { drop }.
  lab.setDesk = d => { const turned = d.on !== lab.desk.on; lab.desk = d; if (!d.on) lab.mixer = null; if (turned) settle(); send(turned ? { listen: listening(), playing: playing(), desk: d } : { desk: d }); if (turned) tell() }
  lab.deck = o => send({ deck: o })
  // ---- studio (audio-helper/studio.swift)
  let base = null      // your own settings, while remembered ones for a song or artist are in use
  const sendStudio = () => { send({ listen: listening(), playing: playing(), studio: lab.studio }); settle() }
  lab.setStudio = p => { lab.studio = { ...lab.studio, ...p }; const { bypass, ...keep1 } = lab.studio; if (!base) store.set('studio', keep1); sendStudio(); tell() }
  // ---- the last stage (audio-helper/master.swift)
  lab.setMaster = p => { const m = lab.master; lab.master = { ...m, ...p, comp: { ...m.comp, ...p.comp }, limit: { ...m.limit, ...p.limit } }; const { bypass, mono, freeze, ...keep2 } = lab.master; store.set('master', keep2); send({ listen: listening(), playing: playing(), master: LOGIC.masterPayload(lab.master) }); settle(); tell() }
  lab.dynamics = name => lab.setMaster(LOGIC.applyDynamics(lab.master, LOGIC.DYNAMICS[name] ?? {}))
  /** Sets the output device to the music's own rate while it plays. Spotify's music is 44.1 kHz unless it says otherwise. */
  let goal = 44100; const musicRate = () => +P.PlayerAPI._state?.playbackQuality?.playingSampleRateHz || 44100, followRate = () => { const r = musicRate(); if (lab.match && r !== goal) { goal = r; send({ match: { on: true, rate: r } }) } }
  lab.portion = ['auto', 'short', 'steady'].includes(store.get('portion', 'auto')) ? store.get('portion', 'auto') : 'auto'; lab.setPortion = v => { lab.portion = v; store.set('portion', v); send({ pace: v }); tell() }
  lab.setMatch = v => { lab.match = v; store.set('match', v); send({ match: { on: v, rate: goal = musicRate() } }); settle(); tell() }
  lab.askOutputs = () => send({ devices: 1 }); lab.sendCue = c => { cueNow = c; send({ cue: c }) }; let cueNow = null
  /** Energy, processor and memory of Spotify and Signal Audio every two seconds, while f is given. */
  lab.watchCosts = f => { lab.onCosts = f; costly = !!f; settle(); send({ vitals: !!f }) }; let costly = false
  // ---- the menu bar player and Discord. Both only hear about songs while they are switched on
  const album = i => i?.album?.name ?? i?.metadata?.album_title ?? '', big1 = i => { const l = i?.album?.images ?? i?.images ?? [], b = l.reduce((a, x) => (x.width ?? 0) > (a?.width ?? -1) ? x : a, null) ?? l[0]; return (i?.metadata?.image_xlarge_url ?? b?.url ?? i?.metadata?.image_url ?? '').replace('spotify:image:', 'https://i.scdn.co/image/') }
  let told1 = '', told2 = ''; const shade = () => getComputedStyle(document.documentElement).getPropertyValue('--spice-button').trim()
  /** Fills in {song}, {artist}, {album}, {bpm}, {key} and {plays}. A part whose value isn't known disappears with the separator before it. */
  lab.fill = t => { const s = P.PlayerAPI._state, i = s?.item, f = window.__signal?.facts?.() ?? {}, mine = lab.fm?.data && i && lab.song?.(i.uri, i.name, i.artists?.[0]?.name); return LOGIC.fillText(t, { song: i?.name, artist: (i?.artists ?? []).map(a => a.name).join(', ') || i?.metadata?.artist_name, album: album(i), bpm: f.tempo ? Math.round(f.tempo) : '', key: f.camelot, plays: mine?.plays }) }
  function share(force) {
    if (ws?.readyState !== 1) return; const s = P.PlayerAPI._state, i = s?.item, on = playing(), at = lab.heard() ?? raw(), long = length(), pace1 = lab.pace() * speed()
    if (lab.mini) { const m = { name: i?.name ?? '', artists: (i?.artists ?? []).map(a => a.name).join(', '), image: big1(i), duration: long, position: at, paused: !on, liked: !!liked, speed: pace1, color: shade() }, k = JSON.stringify({ ...m, position: on ? Math.round((Date.now() - at / pace1) / 1500) : Math.round(at / 1000) }); if (force || k !== told1) { told1 = k; send({ now: m }) } }
    const d = lab.discord; if (d.on && d.id || told2) { const show = d.on && d.id && on && i && /^spotify:(track|episode)/.test(i.uri), a = show ? { details: lab.fill(d.details), state: lab.fill(d.state), ...(d.cover ? { image: big1(i), imageText: lab.fill(d.text) } : {}), ...(d.time && long ? { start: Math.round((Date.now() - at / pace1) / 1000) * 1000, end: Math.round((Date.now() + (long - at) / pace1) / 1000) * 1000 } : {}), ...(d.link && /^spotify:track:/.test(i.uri) ? { link: 'https://open.spotify.com/track/' + i.uri.split(':')[2] } : {}) } : null, k = JSON.stringify([d.on && d.id, a && { ...a, start: a.start && Math.round(a.start / 4000), end: 0 }]); if (force || k !== told2) { told2 = d.on && d.id ? k : ''; send({ presence: { id: d.on ? d.id : '', activity: a } }) } }
  }
  let liked = false; const checkLiked = async () => { const u = P.PlayerAPI._state?.item?.uri; if (!lab.mini || !/^spotify:track:/.test(u ?? '')) return; try { liked = !!(await P.LibraryAPI.contains(u))?.[0]; share() } catch {} }
  lab.setMini = v => { lab.mini = v; store.set('mini', v); settle(); told1 = ''; checkLiked(); share(true); tell() }
  lab.setDiscord = p => { lab.discord = { ...lab.discord, ...p }; store.set('discord', lab.discord); settle(); share(true); tell() }
  lab.onRemote = d => { const A = P.PlayerAPI, u = A._state?.item?.uri, f = { toggle: () => playing() ? A.pause() : A.resume(), next: () => A.skipToNext(), previous: () => A.skipToPrevious(), seek: () => Number.isFinite(d.to) && goTo(d.to), show: () => {}, like: async () => { if (!/^spotify:track:/.test(u ?? '')) return; await (liked ? P.LibraryAPI.remove({ uris: [u] }) : P.LibraryAPI.add({ uris: [u] })); liked = !liked; share(true) } }[d.do]; Promise.resolve(f?.()).catch(e => console.warn('[lab] menu bar', e)) }
  lab.shareNow = share
  /** Who needs readings, and how often (seconds). The quickest one decides; with nobody asking, four a second keep the time of loops and levels right. */
  const paces = new Map(), every = () => paces.size ? Math.min(...paces.values()) : .25; let paced = 0
  lab.every = (who, seconds) => { seconds ? paces.set(who, seconds) : paces.delete(who); const v = every(); if (v !== paced) { paced = v; send({ every: v }) } }
  lab.setEase = k => { if (k === easing) return; easing = k; send({ ease: k }) }; let easing = 1
  lab.bench = () => { if (ws?.readyState !== 1 || lab.helper < 10) return false; lab.testing = true; send({ bench: 1 }); tell(); setTimeout(() => { if (lab.testing) { lab.testing = false; tell() } }, 30000); return true }
  lab.chain = () => LOGIC.chain({ source: (t => t && t !== '—' ? t : null)(document.querySelector('#sig-chip span')?.textContent), playing: playing(), exact: lab.data?.exact, speed: lab.slow.rate, desk: lab.desk.on, studio: lab.studio, craft: lab.craft, audio: lab.audio, master: lab.master, live: lab.data?.master, late: lab.data?.late, dev: lab.dev, on: lab.data?.on, match: lab.data?.match })
  lab.mood = name => { const r = LOGIC.applyMood(lab.studio, LOGIC.MOODS[name]); if (r.keep !== null) lab.setSlowKeep(r.keep); lab.setStudio(r.studio); lab.setSlow(r.speed) }
  const whose = () => { const i = P.PlayerAPI._state?.item; return { uri: i?.uri, artists: (i?.artists ?? []).map(a => a.uri).filter(Boolean) } }, kept = () => store.get('recall', {})
  /** Keeps the current sound for this song or its first artist, or forgets it. */
  lab.remember = by => { const w = whose(), key = by === 'song' ? w.uri : w.artists[0]; if (!key) return; const { bypass, ...studio } = lab.studio; store.set('recall', LOGIC.rememberFor(kept(), key, { studio, speed: lab.slow.rate, keep: lab.slow.keep })); lab.recalled = { by, key }; base ??= { studio: { ...LOGIC.STUDIO }, speed: 1 }; tell() }
  lab.forget = () => { const k = lab.recalled?.key; if (!k) return; const { [k]: _, ...rest } = kept(); store.set('recall', rest); lab.recalled = null; tell() }
  function recall() {
    const w = whose(), r = LOGIC.recallFor(kept(), w.uri, w.artists); if (r) { if (!base) { const { bypass, ...studio } = lab.studio; base = { studio, speed: lab.slow.rate } } lab.recalled = { by: r.by, key: r.key }; lab.setStudio({ ...LOGIC.STUDIO, ...r.studio }); lab.slow.keep = r.keep ?? lab.slow.keep; lab.setSlow(r.speed ?? 1) }
    else if (base) { const b = base; base = null; lab.recalled = null; lab.setStudio(b.studio); lab.setSlow(b.speed) }
  }
  // Instruments (audio-helper/ears.swift). Added up per song here and handed to the music engine when it is awake anyway, so listening never wakes it
  const heardSongs = store.get('heard', {}); let heardAt = 0
  function onHeard(h) {
    const id = /^spotify:track:(\w{22})$/.exec(P.PlayerAPI._state?.item?.uri ?? '')?.[1]; if (!id || !playing() || lab.studio.on || lab.desk.on || lab.slow.rate < 1) return      // only the song as it is
    const o = heardSongs[id] ??= { n: 0, sum: {} }; o.n++; for (const [k, v] of Object.entries(h)) o.sum[k] = Math.round(((o.sum[k] ?? 0) + v) * 100) / 100; const ids = Object.keys(heardSongs); if (ids.length > 600) delete heardSongs[ids[0]]; if (Date.now() - heardAt > 20000) { heardAt = Date.now(); store.set('heard', heardSongs) } tell()
  }
  lab.heardNow = id => heardSongs[id] ?? null
  lab.setHearing = v => { lab.hearing = v; store.set('hearing', v); send({ listen: listening(), playing: playing(), hear: v }); settle(); tell() }
  lab.flushHeard = async () => { const now1 = P.PlayerAPI._state?.item?.uri; for (const [id, o] of Object.entries(heardSongs)) { if (now1 === 'spotify:track:' + id && playing()) continue; await window.__sig.call('putInstruments', { id, heard: o.sum, readings: o.n }); delete heardSongs[id] } store.set('heard', heardSongs) }
  // Room correction: a measured response from a sound file, kept in this browser's database
  let roomData = null; const pack = f => { const b = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s) }
  const sendRoom = () => { if (roomData && ws?.readyState === 1) ws.send(JSON.stringify({ room: { l: pack(roomData.l), r: pack(roomData.r), rate: roomData.rate } })) }
  lab.room = () => roomData && { name: roomData.name, seconds: roomData.l.length / roomData.rate }
  lab.setRoom = async file => {
    if (!file) { roomData = null; await lab.db.set('kv', 'room', null); send({ room: { l: '', r: '', rate: 0 } }); return lab.setStudio({ room2: false }) }
    const bytes = await file.arrayBuffer(), rate = new DataView(bytes.slice(0, 4)).getUint32(0) === 0x52494646 ? new DataView(bytes).getUint32(24, true) : 48000; let a; try { a = await new OfflineAudioContext(2, 1, rate).decodeAudioData(bytes) } catch { throw Error('That isn’t a sound file Spotify can read. Use a WAV file.') }
    const most = Math.min(a.length, Math.round(rate * 2), 200000), l = a.getChannelData(0).slice(0, most), r = a.numberOfChannels > 1 ? a.getChannelData(1).slice(0, most) : l; if (!l.some(v => Math.abs(v) > 1e-6)) throw Error('That file is silent.')
    roomData = { l, r, rate, name: file.name, cut: a.length > most }; await lab.db.set('kv', 'room', roomData); sendRoom(); lab.setStudio({ room2: true, on: true }); return roomData
  }
  setTimeout(async () => { try { roomData ??= await lab.db?.get('kv', 'room') ?? null; sendRoom(); tell() } catch {} }, 1500)
  // Headphone measurements: AutoEq's public list on GitHub, only read when you search it
  const AUTOEQ = 'https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results/', ask1 = async u => { const r = await fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw Error(`GitHub answered ${r.status}`); return r.text() }; let phones = null
  lab.headphones = async q => { phones ??= LOGIC.parseHeadphones(await ask1(AUTOEQ + 'INDEX.md')); return LOGIC.findHeadphones(phones, q) }
  lab.headphoneEq = x => ask1(AUTOEQ + x.path + '/' + encodeURIComponent(x.name) + '%20ParametricEQ.txt')
  /** Called for every change Spotify announces. Tells the end of a song from the listener going somewhere else. */
  function followSlow() {
    const s = P.PlayerAPI._state, now = Date.now(), then = seen1, dur = length(); seen1 = { uri: s?.item?.uri, pos: raw(), at: now, on: playing() && !s.isBuffering, dur }
    if (!then || lab.slow.rate >= 1) { if (then?.uri !== seen1.uri) faded = false; return }
    if (!isSong()) return lab.setSlow(1)
    const kind = LOGIC.ownMove({ sameSong: then.uri === seen1.uri, since: now - mine, target: sent, actual: seen1.pos }) ? 'none' : LOGIC.moveKind({ sameSong: then.uri === seen1.uri, expected: then.pos + (then.on ? now - then.at : 0), actual: seen1.pos, duration: then.dur })
    if (kind === 'jump') { send({ jumped: 1 }); behind = 0; faded = false; anchor(seen1.pos) } else if (kind === 'next') { faded = true; anchor(seen1.pos - behind) } else if (place.paused !== !playing()) anchor(lab.heard() ?? seen1.pos)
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
  /** For panels elsewhere that show live sound: counts who is watching. Returns a function to stop. */
  let watchers = 0, pageOpen = false, pageLive = false; const show1 = lab.show; lab.show = (v, live = v) => { pageOpen = v; pageLive = live; show1(pageOpen || watchers > 0, pageLive || watchers > 0) }
  lab.watch = (seconds = .04) => { const me = {}; watchers++; lab.every(me, seconds); lab.show(pageOpen, pageLive); let done = false; return () => { if (done) return; done = true; watchers--; lab.every(me); lab.show(pageOpen, pageLive) } }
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
  /** The color behind lyrics and artwork: the cover's strongest color, dark enough for white text. */
  function glow() { const vivid = b => (Math.max(...b.rgb) - Math.min(...b.rgb) + 12) * b.share ** .4, best = [...lab.palette].sort((a, b) => vivid(b) - vivid(a))[0], st = document.documentElement.style; if (!best) return st.removeProperty('--sig-cover'); let c = best.rgb.slice(); for (let i = 0; i < 60 && lum(c) > .055; i++) c = c.map(v => v * .95); st.setProperty('--sig-cover', hex(c)) }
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
    if (!ours()) for (const row of document.querySelectorAll('.main-trackList-trackListRow')) { const main = row.querySelector('.main-trackList-rowMainContent'), s = lab.song(rowUri(row), main?.firstElementChild?.textContent, main?.querySelector('a[href^="/artist/"]')?.textContent); put(row.querySelector('.main-trackList-rowSectionEnd'), 'fm', s ? `${s.plays.toLocaleString()}×` : '') }
    const item = P.PlayerAPI._state?.item, s = item && lab.song(item.uri, item.name, item.artists?.[0]?.name); put(document.querySelector('.main-nowPlayingWidget-nowPlaying'), 'fm', s ? count(s.plays) : '')
    const [, type, id] = P.History.location.pathname.split('/'), v = type === 'artist' ? lab.artist(`spotify:artist:${id}`) : type === 'track' ? lab.song(`spotify:track:${id}`) : null, title = document.querySelector('.Root__main-view .main-entityHeader-title, .Root__main-view [data-testid="adaptiveEntityTitle"]')
    for (const e of document.querySelectorAll('[data-fm-head]')) if (e !== title) delete e.dataset.fmHead
    put(title, 'fmHead', v ? `You: ${count(v.plays)} · ${v.min.toLocaleString()} min · your #${v.rank.toLocaleString()} ${type === 'artist' ? 'artist' : 'song'}` : '')
  }
  // Spotify's page tells us when rows appear; several changes in a row are handled once.
  let pageWait = 0, painted = 0; const paintNow = () => { pageWait = 0; painted = performance.now(); try { if (!ours()) window.__colors?.mark?.(); paintPages() } catch (e) { console.warn('[lab] page stats', e) } }, paintSoon = () => { if (!pageWait && !document.hidden) pageWait = setTimeout(paintNow, performance.now() - painted > 500 ? 16 : 220) }
  const pageWatch = new MutationObserver(paintSoon), ours = () => /^\/(dna|lab|dj|space|everynoise|lyrics)\b/.test(P.History.location.pathname), hook = () => { pageWatch.disconnect(); for (const e of [ours() ? null : document.querySelector('.Root__main-view'), document.querySelector('.Root__now-playing-bar')]) if (e) pageWatch.observe(e, { childList: true, subtree: true }); paintSoon() }, unHistory = P.History.listen?.(() => { hook(); if (!ours()) setTimeout(paintSoon, 900) })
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
    clearTimeout(alarm); followSlow(); followRate(); share()
    if (playing() !== was) { was = playing(); send({ playing: was }) }
    if (speed() !== rate) { rate = speed(); if (!lab.keepPitch) lab.resend() }
    const fresh = item?.uri !== uri, first = uri === null
    if (fresh) { uri = item?.uri; heard = 0; logged = false; liked = false; checkLiked() }
    if (on) { since = now; left = Math.max(0, (+s.duration || 6e5) - (+s.positionAsOfTimestamp || 0)) / speed(); if (!logged) alarm = setTimeout(() => { heard += Math.min(Date.now() - since, left + 1500); since = Date.now(); heard >= 29900 ? record() : changed() }, Math.max(50, 30000 - heard)) }
    if (!fresh) return
    recall(); if (!first) lab.reset(); tell(); paintSoon()
    try { const p = await colours(item); if (uri === item?.uri) { lab.palette = p; glow(); tint(); tell() } } catch { lab.palette = []; glow(); tint() }
  }
  const events = P.PlayerAPI._events ?? P.PlayerAPI.getEvents?.(); events?.addListener('update', changed); changed()
  lab.stop = () => { stopped = true; document.removeEventListener('visibilitychange', seen); window.removeEventListener('signal:colors', tint); events?.removeListener('update', changed); clearTimeout(alarm); clearInterval(dayTimer); unlistenPages(); style.remove(); clearTimeout(firstDay); clearTimeout(retry); ws?.close(); listeners.clear() }
  settle()
})()
