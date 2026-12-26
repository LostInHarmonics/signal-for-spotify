// SIGNAL lyrics: a full page and a small version for the Now Playing panel. Both follow the words. Nothing runs between words: each one is a single CSS transition.
;(async function signalLyrics() {
  const X = null /*LYRICS LOGIC*/
  const until = async f => { for (let i = 0; i < 240; i++) { try { const v = f(); if (v) return v } catch {} await new Promise(r => setTimeout(r, 250)) } }
  const P = await until(() => Spicetify.Platform?.PlayerAPI?._state && Spicetify.Platform?.History && Spicetify.Platform); if (!P) return console.warn('[lyrics] Spotify is not ready'); window.__lyrics?.stop()
  const q = (s, e = document) => e.querySelector(s), h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k === 'class' ? e.className = v : e.setAttribute(k, v); e.append(...kids.filter(x => x != null)); return e }
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('lyrics:' + k)) ?? d } catch { return d } }, set: (k, v) => { try { localStorage.setItem('lyrics:' + k, JSON.stringify(v)) } catch {} } }
  const state = () => P.PlayerAPI._state ?? {}, playing = () => { const s = state(); return !!s.item && !s.isPaused && !s.isBuffering }
  const shift = () => store.get('shift', {})[id] ?? 0, now = () => { const s = state(), slow = window.__lab?.heard?.(); return (slow ?? (+s.positionAsOfTimestamp || 0) + (playing() ? (Date.now() - +s.timestamp) * (+s.speed || 1) : 0)) + shift() }
  let id = '', song = null, status = 'idle', views = new Set(), timer = 0, size = store.get('size', 1), words = store.get('words', true), turn = 0

  // ---- the lyrics
  const kept = new Map()
  async function fetchLyrics(track, image) {
    if (kept.has(track)) return kept.get(track)
    const get = async path => { const r = await P.RequestBuilder.build().withHost('https://spclient.wg.spotify.com/color-lyrics/v2').withPath(path).withQueryParameters({ format: 'json', vocalRemoval: 'false', market: 'from_token' }).send(); if (r?.status && r.status >= 400) throw Object.assign(Error('lyrics ' + r.status), { status: r.status }); return r?.body ?? null }
    let raw = null; try { raw = await get(`/track/${track}` + (image ? `/image/${encodeURIComponent(image)}` : '')) } catch (e) { if (e?.status !== 404) raw = await get(`/track/${track}`).catch(x => { if (x?.status === 404) return null; throw x }) }
    kept.set(track, raw); if (kept.size > 12) kept.delete(kept.keys().next().value); return raw
  }
  async function change() {
    const item = state().item, next = /^spotify:track:(\w+)$/.exec(item?.linkedFrom?.uri ?? item?.uri ?? '')?.[1] ?? ''; if (next === id) return tick()
    id = next; song = null; const mine = ++turn; status = id ? 'loading' : 'none'; draw(); if (!id || !views.size) { status = id ? 'waiting' : 'none'; return }
    try {
      const raw = await fetchLyrics(id, item.album?.images?.[0]?.url ?? item.images?.[0]?.url); if (mine !== turn) return
      const facts = window.__signal?.facts?.(), g = facts?.segs, on = g ? Array.from({ length: g.length / 3 }, (_, i) => Math.round(g[i * 3] * 1000)) : []
      song = X.parse(raw, on, +item.duration?.milliseconds || +state().duration || 0); status = song ? 'ready' : 'none'
    } catch (e) { if (mine !== turn) return; status = 'error'; console.warn('[lyrics]', e) }
    draw()
  }
  const wake = () => { if (status === 'waiting') { id = ''; change() } else tick() }

  // ---- one view: a list of lines that glides so the current one stays in place
  class View {
    constructor(root, small) { this.small = small; this.free = 0; this.list = h('div', { class: 'ly-list' }); this.box = h('div', { class: 'ly-box' }, this.list); this.back = h('button', { class: 'ly-follow', type: 'button', onclick: () => this.follow() }, 'Back to the current line'); root.append(this.box, this.back); this.line = -2
      this.box.addEventListener('wheel', e => { if (this.small || !song?.synced) return; e.preventDefault(); this.free = Date.now(); this.y = Math.min(this.box.clientHeight * .4, Math.max(this.box.clientHeight * .6 - this.list.offsetHeight, (this.y ?? 0) - e.deltaY)); this.list.style.transition = 'none'; this.list.style.transform = `translateY(${this.y}px)`; this.back.classList.add('on'); clearTimeout(this.wait); this.wait = setTimeout(() => this.follow(), 5000) }, { passive: false })
      this.ro = new ResizeObserver(() => { this.mid = null; this.place(false) }); this.ro.observe(this.box); this.ro.observe(this.list) }
    follow() { clearTimeout(this.wait); this.free = 0; this.back.classList.remove('on'); this.place(true) }
    draw() {
      this.line = -2; this.free = 0; this.back.classList.remove('on'); const say = { loading: 'Looking for lyrics…', waiting: 'Looking for lyrics…', none: 'No lyrics for this one. Enjoy the sound.', error: 'Couldn’t load the lyrics.', idle: '' }[status]
      this.box.classList.toggle('ly-plain', !!song && !song.synced); this.list.style.transform = ''; this.y = 0; this.mid = null
      if (!song) { this.rows = []; this.list.replaceChildren(h('p', { class: 'ly-say' }, say ?? '')); return }
      this.rows = song.lines.map(l => { const e = h(song.synced ? 'button' : 'p', { class: 'ly-line' + (l.rest ? ' ly-rest' : ''), ...(song.synced ? { type: 'button', 'aria-label': l.rest ? 'Instrumental' : l.text, onclick: () => { P.PlayerAPI.seekTo(Math.max(0, Math.round(l.start - shift()))); this.follow() } } : {}) }); const s = l.rest ? [0, 1, 2].map(() => h('i')) : words && song.synced ? l.words.map(w => h('span', {}, w.text)) : [h('span', {}, l.text)]; e.append(...s); return { e, s } })
      this.list.replaceChildren(...this.rows.map(r => r.e)); if (!this.small && song.provider) this.list.append(h('p', { class: 'ly-from' }, `Lyrics from ${song.provider}`))
    }
    /** Where every line sits. Asking the page for this makes it lay everything out, so it is asked once per song and size, not once per line. */
    measure() { this.tall = this.box.clientHeight; this.mid = this.rows.map(({ e }) => e.offsetTop + e.offsetHeight / 2) }
    place(smooth) { const i = Math.max(0, this.line); if (!this.rows?.[i] || !song?.synced || this.free) return; if (!this.mid) this.measure(); this.y = this.tall * (this.small ? .3 : .38) - this.mid[i]; this.list.style.transition = smooth ? '' : 'none'; this.list.style.transform = `translateY(${this.y}px)` }
    show(t) {
      if (!song?.synced || !this.rows?.length) return; const i = X.at(song.lines, t)
      if (i !== this.line) { const far = Math.abs(i - this.line) > 3 || this.line === -2; this.rows.forEach(({ e, s }, k) => { const c = k < i ? 'past' : k === i ? 'on' : ''; if (e.dataset.at !== c) { e.dataset.at = c; if (k !== i) for (const x of s) { x.style.transition = ''; x.className = '' } if (c === 'on') e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current') } }); this.line = i; this.place(!far) }
      const l = song.lines[i], row = this.rows[i]; if (!l) return
      if (l.rest) { const d = (l.end - l.start) / 3; row.s.forEach((x, k) => { x.className = t >= l.start + d * k ? 'sung' : '' }); return }
      if (!words) { row.s[0].className = 'sung'; return }
      row.s.forEach((x, k) => { const w = l.words[k], c = t >= w.start ? 'sung' : ''; if (x.className !== c) { const ms = c && playing() ? Math.max(60, Math.min(4000, w.end - Math.max(t, w.start))) : 0; x.style.transition = ms ? `background-position ${Math.round(ms)}ms steps(${Math.max(3, Math.round(ms / (window.__signalCare?.step ? 80 : this.small ? 50 : 30)))})` : 'none'; x.className = c } })
    }
    stop() { this.ro.disconnect(); clearTimeout(this.wait) }
  }
  function draw() { for (const v of views) v.draw(); dress(); fill(); tick() }
  function tick() {
    clearTimeout(timer); if (!views.size || document.hidden && !window.__space?.floating()) return; const t = now(); for (const v of views) v.show(t); if (!song?.synced || !playing()) return
    const i = X.at(song.lines, t), l = song.lines[i]; let n = X.next(song.lines, t); if (l?.rest) { const d = (l.end - l.start) / 3; n = Math.min(n, l.start + d * (Math.floor((t - l.start) / d) + 1)) }
    if (Number.isFinite(n)) timer = setTimeout(tick, Math.max(12, (n - t) / ((+state().speed || 1) * (window.__lab?.pace?.() ?? 1)) + 3))
  }

  // ---- the page
  let page = null, art = ''
  const cover = () => { const l = state().item?.album?.images ?? state().item?.images ?? [], u = (l.find(x => x.label === 'xlarge' || x.label === 'large') ?? l.at(-1))?.url ?? ''; return u.replace('spotify:image:', 'https://i.scdn.co/image/') }
  /** The backdrop is the cover, drawn tiny once and stretched: a wide soft blur that costs nothing while the song plays. */
  async function backdrop(url) {
    const c = page?.sky; if (!c || !/^(https|data):/.test(url)) return; const im = new Image(); im.crossOrigin = 'anonymous'; im.src = url; try { await im.decode() } catch { return } if (url !== art || !page) return
    // Down to 6 by 6 and back up in steps: each step smooths the last, so no edge of the cover survives
    let from = im, g; for (const n of [48, 12, 6, 12, 24, 48, 96]) { const s = n === 96 ? c : document.createElement('canvas'); s.width = s.height = n; g = s.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, n, n); from = s }
    const d = g.getImageData(0, 0, 96, 96).data; let y = 0; for (let i = 0; i < d.length; i += 4) y += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]; y /= d.length / 4 * 255
    page.root.style.setProperty('--ly-shade', (.34 + Math.max(0, y - .25) * .62).toFixed(2)); c.classList.remove('in'); void c.offsetWidth; c.classList.add('in')
  }
  function dress() {
    if (!page) return; const i = state().item, u = cover(); page.title.textContent = i?.name ?? ''; page.artist.textContent = i?.artists?.map(a => a.name).join(', ') || i?.metadata?.artist_name || ''
    if (u !== art) { art = u; if (u) { page.art.src = u; backdrop(u) } else page.art.removeAttribute('src') } tools()
  }
  function tools() {
    if (!page) return; const b = (t, label, f, on) => h('button', { type: 'button', 'aria-label': label, title: label, ...(on == null ? {} : { 'aria-pressed': String(on) }), onclick: f }, t), s = shift(), set = v => { const a = store.get('shift', {}); v ? a[id] = v : delete a[id]; store.set('shift', Object.fromEntries(Object.entries(a).slice(-300))); for (const x of views) x.line = -2; tools(); tick() }
    const kind = !song?.synced ? song ? 'No timing for this song' : '' : song.exact ? 'Word timing from Spotify' : words ? 'Word timing estimated from the line' : 'Timed by line'
    page.tools.replaceChildren(h('span', {}, kind), ...(song?.synced ? [b('Words', 'Follow each word', () => { words = !words; store.set('words', words); draw() }, words), b('−', 'Lyrics are early: show them later', () => set(s - 100)), h('output', { title: 'Shift for this song' }, `${s > 0 ? '+' : ''}${(s / 1000).toFixed(1)} s`), b('+', 'Lyrics are late: show them sooner', () => set(s + 100))] : []), b('A', 'Smaller text', () => resize(-.1)), b('A', 'Larger text', () => resize(.1)), b(document.fullscreenElement ? 'Exit' : 'Full screen', 'Full screen', () => document.fullscreenElement ? document.exitFullscreen() : page.root.requestFullscreen?.().catch(() => {})), b('✕', 'Close lyrics', async () => { if (document.fullscreenElement) await document.exitFullscreen(); if (isOpen()) flip() }))
    page.tools.querySelectorAll('button')[song?.synced ? 4 : 1]?.classList.add('big')
  }
  const resize = d => { size = Math.min(1.6, Math.max(.6, +(size + d).toFixed(1))); store.set('size', size); page?.root.style.setProperty('--ly-size', size); for (const v of views) { v.mid = null; v.place(false) } }
  function openPage() {
    const host = q('.Root__main-view'); if (page || !host) return; const e = { sky: h('canvas', { class: 'ly-sky', 'aria-hidden': 'true' }), art: h('img', { class: 'ly-art', alt: '' }), title: h('h1'), artist: h('p'), tools: h('div', { class: 'ly-tools' }), words: h('div', { class: 'ly-words' }) }
    e.root = h('section', { id: 'sig-lyrics', 'aria-label': 'Lyrics' }, e.sky, h('div', { class: 'ly-in' }, h('div', { class: 'ly-side' }, e.art, h('div', {}, e.title, e.artist)), e.words), e.tools); e.root.style.setProperty('--ly-size', size); host.append(e.root); page = e; art = ''; e.view = new View(e.words, false); views.add(e.view); e.view.draw(); dress(); wake()
  }
  function closePage() { if (!page) return; views.delete(page.view); page.view.stop(); page.root.remove(); page = null }

  // ---- the small one, in the Now Playing panel. It takes the height that is left, so hiding other sections leaves no empty space.
  // Everything in it lives in a shadow root. Spotify's scrollbar for this panel watches every class and style below it and measures the whole window again after each change; it can't see into a shadow root, so the words can light up without that.
  let mini = null, frame = 0, sheet = null; const COL = '.main-nowPlayingView-container .main-actionBar-ActionBarContainer > div > div:has(> div:nth-child(2) > div:nth-child(3)) > div:nth-child(2)'
  function side() {
    const hidden = (window.__layout?.state().side ?? []).includes('Lyrics preview'), found = hidden ? null : q(COL), col = found && q('.main-trackInfo-overlay', found) ? found : null
    if (mini && (mini.col !== col || !mini.box.isConnected)) { views.delete(mini.view); mini.view.stop(); mini.ro.disconnect(); mini.box.remove(); mini = null }
    document.body.classList.toggle('ly-side-on', !!col)
    if (col && !mini) {
      const inner = h('div', { class: 'ly-words' }), facts = h('div', { class: 'ly-facts' }), box = h('div', { class: 'ly-mini-host' }), card = h('div', { class: 'ly-mini' }, h('button', { class: 'ly-open', type: 'button', onclick: () => P.History.push('/lyrics') }, 'Lyrics', h('span', {}, 'Open')), inner, facts), root = box.attachShadow({ mode: 'open' }); if (!sheet) { sheet = new CSSStyleSheet(); sheet.replaceSync(BASE + style.textContent) } root.adoptedStyleSheets = [sheet]; root.append(card); col.children[1] ? col.children[1].after(box) : col.append(box)
      mini = { col, box, card, facts, view: new View(inner, true), ro: new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fill) }) }; views.add(mini.view); mini.ro.observe(col); mini.ro.observe(col.closest('.main-nowPlayingView-container')); mini.view.draw(); wake()
    }
    fill()
  }
  function fill() {
    if (!mini) return; const none = status === 'none', panel = mini.col.closest('.main-nowPlayingView-container').getBoundingClientRect(), scroll = mini.col.parentElement.getBoundingClientRect(), box = mini.box.getBoundingClientRect(); mini.card.classList.toggle('none', none); if (!panel.height) return
    const under = [...mini.col.children].slice([...mini.col.children].indexOf(mini.box) + 1).reduce((n, e) => n + [...e.children].reduce((m, x) => m + (x.matches('[data-testid="lyrics-npv-section"]') ? 0 : x.offsetHeight), 0), 0), room = panel.height - (box.top - scroll.top) - 14
    const want = Math.round(Math.max(210, under > 40 ? Math.min(300, room) : room)); if (Math.abs((mini.h ?? 0) - want) > 2) { mini.h = want; mini.box.style.height = want + 'px'; mini.view.place(false) }
    if (none) facts(); else mini.facts.replaceChildren()
  }
  /** For songs without lyrics. Only what is known is shown. */
  function facts() {
    const i = state().item, f = window.__signal?.facts?.(), l = i && window.__lab?.song?.(i.uri, i.name, i.artists?.[0]?.name), a = i && window.__lab?.artist?.(i.artists?.[0]?.uri), n = (v, d = 0) => v.toLocaleString(undefined, { maximumFractionDigits: d }), t = [l && [n(l.plays), 'times played'], l && ['#' + n(l.rank), 'in your songs'], a && [n(a.plays), 'plays of this artist'], a && ['#' + n(a.rank), 'in your artists'], f?.tempo && [n(f.tempo), 'BPM'], f?.camelot && [f.camelot, f.key], Number.isFinite(f?.loudness) && [n(f.loudness, 1), 'dB on average'], Number.isFinite(f?.range) && [n(f.range, 1), 'dB from quiet to loud']].filter(Boolean), k = JSON.stringify(t); if (mini.said === k && mini.facts.childElementCount) return
    mini.said = k; mini.facts.replaceChildren(...t.map(([a, b]) => h('div', {}, h('b', {}, a), h('span', { title: b }, b))))
  }
  // ---- the button in the player bar: opens the page, and closes it by going back to where you were
  const ICON = 'M13.4 2.6a4.2 4.2 0 0 0-6.7 4.8L2 12.1V14h1.9l4.7-4.7a4.2 4.2 0 0 0 4.8-6.7Zm-1.1 1.1a2.7 2.7 0 1 1-3.8 3.8 2.7 2.7 0 0 1 3.8-3.8Z', isOpen = () => P.History.location?.pathname === '/lyrics'
  let before = '/'     // the page to return to
  const flip = () => { if (!isOpen()) return P.History.push('/lyrics'); const back = before; if (P.History.goBack && back !== '/') { P.History.goBack(); setTimeout(() => { if (isOpen()) P.History.push(back) }, 400) } else P.History.push(back) }
  const button = h('button', { id: 'sig-lyrics-btn', type: 'button', onclick: flip }); button.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="${ICON}"/></svg>`
  function mountButton() {
    const bar = q('.main-nowPlayingBar-extraControls'); if (!bar) return; if (button.parentNode !== bar) { const chip = q('#sig-chip', bar); let at = q('[data-testid="lyrics-button"]', bar); while (at && at.parentNode !== bar) at = at.parentNode; at ? at.before(button) : chip?.parentNode === bar ? chip.after(button) : bar.prepend(button) }
    const on = isOpen(), say = on ? 'Close lyrics' : 'Open lyrics'; if (button.title !== say) { button.title = say; button.setAttribute('aria-label', say); button.setAttribute('aria-pressed', String(on)) }
  }
  const onEsc = e => { if (e.key === 'Escape' && page && !document.fullscreenElement && !e.defaultPrevented && !q('#sig-panel,#sig-palette,#sig-custom') && !document.activeElement?.closest('[role="dialog"]') && !/^(INPUT|TEXTAREA)$/.test(e.target?.tagName)) flip() }
  let soon = 0; const later = () => { soon ||= setTimeout(() => { soon = 0; side() }, 180) }, watch = new MutationObserver(later)
  const route = () => { if (isOpen()) openPage(); else { before = (P.History.location?.pathname ?? '/') + (P.History.location?.search ?? ''); closePage() } mountButton(); later() }, barWatch = new MutationObserver(() => { if (!button.isConnected) mountButton() })

  /** Spotify's page-wide resets don't reach into a shadow root. */
  const BASE = '*,*::before,*::after{box-sizing:border-box} button{margin:0;font-family:inherit;letter-spacing:inherit;text-align:inherit;-webkit-tap-highlight-color:transparent} b{font-weight:700}\n'
  const style = h('style', { id: 'sig-lyrics-style' }); style.textContent = `
  #sig-lyrics{position:absolute;inset:0;z-index:6;overflow:hidden;background:#15100f;color:#fff;container-type:size}
  .ly-sky{position:absolute;inset:-6%;width:112%;height:112%;opacity:0;filter:saturate(1.3)} .ly-sky.in{opacity:1;transition:opacity 1.1s} #sig-lyrics::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,calc(var(--ly-shade,.4) + .1)),rgba(0,0,0,var(--ly-shade,.4)));pointer-events:none}
  .ly-in{position:relative;z-index:1;display:grid;grid-template-columns:minmax(180px,30%) minmax(0,1fr);gap:clamp(20px,5cqw,80px);height:100%;padding:0 clamp(20px,5cqw,80px)}
  .ly-side,.ly-words,.ly-tools{position:relative;z-index:1} .ly-side{align-self:center;display:grid;gap:20px;min-width:0} .ly-art{width:100%;aspect-ratio:1;object-fit:cover;border-radius:6px;box-shadow:0 24px 70px #0009} .ly-side h1{margin:0;font-size:clamp(18px,2.4cqw,34px);line-height:1.15;font-weight:700;text-wrap:balance;color:#fff} .ly-side p{margin:6px 0 0;font-size:clamp(13px,1.3cqw,18px);color:#ffffffb8}
  .ly-words{min-width:0;min-height:0;height:100%} .ly-box{position:absolute;inset:0;overflow:hidden;-webkit-mask-image:linear-gradient(#0000,#000 16%,#000 76%,#0000);mask-image:linear-gradient(#0000,#000 16%,#000 76%,#0000)} .ly-box.ly-plain{overflow:auto;padding:12cqh 0 20cqh} .ly-list{position:relative;transition:transform .55s cubic-bezier(.22,.8,.25,1)}
  .ly-line{display:block;width:100%;margin:0;padding:.24em 0;border:0;background:none;text-align:left;font:inherit;font-size:calc(clamp(22px,4.1cqw,52px)*var(--ly-size,1));font-weight:700;line-height:1.22;letter-spacing:-.012em;color:#ffffff52;text-wrap:balance;transform-origin:0 50%;transform:scale(.94);transition:transform .45s,color .45s;overflow-wrap:break-word} button.ly-line{cursor:pointer} button.ly-line:hover{color:#ffffffa0} .ly-line:focus-visible{outline:2px solid #fff;outline-offset:2px} .ly-line[data-at=past]{color:#ffffff7a} .ly-line[data-at=on]{transform:none;color:#ffffff66} .ly-plain .ly-line{color:#ffffffe6;transform:none;font-weight:600}
  .ly-line[data-at=on] span{color:transparent;background:linear-gradient(90deg,#fff 0 48%,#ffffff66 56% 100%) 100% 0/220% 100% no-repeat;-webkit-background-clip:text;background-clip:text;transition:background-position 0ms linear} .ly-line[data-at=on] span.sung{background-position:0 0}
  .ly-rest{display:flex;gap:.35em;padding:.5em 0} .ly-rest i{width:.3em;height:.3em;border-radius:50%;background:#ffffff40;transition:background .4s,transform .4s} .ly-rest i.sung{background:#fff;transform:scale(1.25)} .ly-rest:not([data-at=on]){opacity:.35}
  .ly-say{margin:34cqh 0 0;font-size:clamp(18px,2.6cqw,30px);font-weight:600;color:#ffffffb0} .ly-from{margin:40px 0;font-size:12px;color:#ffffff80}
  .ly-follow{position:absolute;z-index:2;left:0;bottom:64px;padding:8px 14px;border:0;border-radius:99px;background:#fff;color:#1a1210;font:600 13px/1 inherit;cursor:pointer;opacity:0;pointer-events:none;transition:opacity .2s} .ly-follow.on{opacity:1;pointer-events:auto}
  .ly-tools{position:absolute;right:clamp(12px,2.4vw,32px);bottom:14px;display:flex;align-items:center;gap:4px;font-size:12px;color:#ffffffa8} .ly-tools span{margin-right:8px} .ly-tools button{min-width:28px;height:28px;padding:0 9px;border:0;border-radius:99px;background:#ffffff1f;color:#fff;font:600 12px/1 inherit;cursor:pointer} .ly-tools button:hover{background:#ffffff38} .ly-tools button[aria-pressed=true]{background:#fff;color:#1a1210} .ly-tools .big{font-size:15px} .ly-tools output{min-width:42px;text-align:center;font-variant-numeric:tabular-nums} .ly-tools button:focus-visible,.ly-follow:focus-visible{outline:2px solid #fff;outline-offset:2px}
  @container (max-width:720px){.ly-in{grid-template-columns:minmax(0,1fr)} .ly-side{position:absolute;z-index:2;left:clamp(20px,5cqw,80px);top:14px;display:flex;align-items:center;gap:12px;right:0} .ly-side .ly-art{width:52px} .ly-side h1{font-size:15px} .ly-side p{margin:2px 0 0;font-size:12px} .ly-tools span{display:none}}
  .ly-side-on .main-nowPlayingView-container [data-testid="lyrics-npv-section"]{display:none!important}
  .ly-side-on.sig-fit .main-nowPlayingView-container .main-actionBar-ActionBarContainer>div>div:has(>div:nth-child(2)>div:nth-child(3)){padding:12px 16px!important;gap:10px!important} .ly-side-on.sig-fit .main-nowPlayingView-container .main-actionBar-ActionBarContainer>div>div>div:nth-child(2):has(.ly-mini-host){gap:8px!important} .ly-side-on .main-nowPlayingView-container :has(>.ly-mini-host)>div:nth-child(2){margin-bottom:2px!important}
  .ly-mini-host{position:relative;z-index:1;flex:none;height:236px} .ly-mini{container-type:inline-size;display:flex;flex-direction:column;height:100%;padding:12px 14px;border-radius:6px;background:var(--spice-card);color:var(--spice-text)} .ly-mini.none .ly-words{flex:none;height:26px} .ly-mini.none .ly-box{position:static;-webkit-mask-image:none;mask-image:none} .ly-mini .ly-open{display:flex;justify-content:space-between;padding:0 0 6px;border:0;background:none;color:inherit;font:700 13px/1.4 inherit;cursor:pointer} .ly-open span{color:var(--spice-button)}
  .ly-facts{display:none} .ly-mini.none .ly-facts{flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:minmax(0,1fr);gap:8px;margin-top:10px} .ly-facts div:last-child:nth-child(odd){grid-column:span 2} .ly-facts div{display:flex;flex-direction:column;justify-content:center;min-width:0;padding:8px 12px;border-radius:4px;background:color-mix(in srgb,var(--spice-text) 6%,transparent)} .ly-facts b{font-size:clamp(22px,9cqi,34px);line-height:1.15;color:var(--spice-button);font-variant-numeric:tabular-nums} .ly-facts span{font-size:12px;color:var(--spice-subtext);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ly-mini .ly-words{flex:1} .ly-mini .ly-line{font-size:clamp(17px,5.2cqi,22px);padding:.2em 0;letter-spacing:0;color:color-mix(in srgb,var(--spice-text) 38%,transparent)} .ly-mini .ly-line[data-at=past]{color:color-mix(in srgb,var(--spice-text) 50%,transparent)} .ly-mini .ly-line[data-at=on] span{background-image:linear-gradient(90deg,var(--spice-button) 0 48%,color-mix(in srgb,var(--spice-text) 48%,transparent) 56% 100%)} .ly-mini .ly-plain .ly-line{color:var(--spice-text)} .ly-mini .ly-box.ly-plain{padding:0} .ly-mini .ly-rest i{background:color-mix(in srgb,var(--spice-text) 25%,transparent)} .ly-mini .ly-rest i.sung{background:var(--spice-button)} .ly-mini .ly-say{margin:0;font-size:13px;font-weight:500;color:var(--spice-subtext)} .ly-mini .ly-box{-webkit-mask-image:linear-gradient(#0000,#000 12%,#000 80%,#0000);mask-image:linear-gradient(#0000,#000 12%,#000 80%,#0000)}
  .main-nowPlayingBar-extraControls:has(#sig-lyrics-btn) [data-testid="lyrics-button"]{display:none!important}
  #sig-lyrics-btn{position:relative;flex:none;display:grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:2px;background:none;color:var(--spice-subtext);cursor:pointer} #sig-lyrics-btn:hover{color:var(--spice-text)} #sig-lyrics-btn[aria-pressed=true]{color:var(--spice-button)} #sig-lyrics-btn[aria-pressed=true]::after{content:"";position:absolute;bottom:2px;width:4px;height:4px;border-radius:50%;background:currentColor} #sig-lyrics-btn:focus-visible{outline:2px solid var(--spice-button);outline-offset:-2px}
  @media (prefers-reduced-motion:reduce){.ly-list,.ly-line,.ly-sky.in,.ly-rest i{transition:none!important} .ly-line{transform:none}}`
  document.head.append(style)
  const events = P.PlayerAPI._events, onUpdate = () => { for (const v of views) if (!playing()) v.line = v.line; change(); if (page) dress() }, onView = () => { if (!document.hidden) { for (const v of views) v.line = -2; wake() } else clearTimeout(timer) }, onFull = () => tools()
  events?.addListener('update', onUpdate); document.addEventListener('visibilitychange', onView); document.addEventListener('fullscreenchange', onFull); const off = P.History.listen?.(route)
  const rail = await until(() => q('.Root__right-sidebar')); if (rail) watch.observe(rail, { childList: true, subtree: true })
  const foot = await until(() => q('.main-nowPlayingBar-extraControls') && q('.Root__now-playing-bar')); if (foot) { mountButton(); barWatch.observe(foot, { childList: true, subtree: true }) } window.addEventListener('keydown', onEsc)
  window.addEventListener('lab:recount', fill); window.__lyrics = { /** Lines with times for any song: [{ t (seconds), words }], or [] when Spotify has none or they aren't timed. */ async lines(id, image) { const r = X.parse(await fetchLyrics(id, image), [], 0); return !r?.synced ? [] : r.lines.map(l => ({ t: l.start / 1000, words: l.rest ? '♪' : 'la' })) }, attach(box, small = true) { const v = new View(box, small); views.add(v); v.draw(); wake(); return () => { views.delete(v); v.stop() } }, side, flip, song: () => song, status: () => status, now, tick, change, stop() { clearTimeout(timer); clearTimeout(soon); events?.removeListener('update', onUpdate); document.removeEventListener('visibilitychange', onView); document.removeEventListener('fullscreenchange', onFull); off?.(); watch.disconnect(); barWatch.disconnect(); window.removeEventListener('keydown', onEsc); button.remove(); closePage(); window.removeEventListener('lab:recount', fill); if (mini) { mini.view.stop(); mini.ro.disconnect(); mini.box.remove() } document.body.classList.remove('ly-side-on'); style.remove() } }
  route(); change()
})()
