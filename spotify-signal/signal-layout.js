// SIGNAL layout: tabs that stay put at any window size, tighter spacing, a library list you can trim, and switches to hide parts of Spotify.
// Nothing is removed from Spotify or your account: hidden things are only not drawn. Settings stay in this app's localStorage.
;(async function layout() {
  const nap = ms => new Promise(r => setTimeout(r, ms)), q = (s, e = document) => e.querySelector(s), qa = (s, e = document) => [...e.querySelectorAll(s)]
  let P; for (let i = 0; i < 480 && !P; i++) { try { if (Spicetify.Platform.LibraryAPI && Spicetify.Platform.History && Spicetify.Config && q('.Root__nav-bar')) P = Spicetify.Platform } catch {} if (!P) await nap(125) }
  if (!P) return console.error('[layout] Spotify did not finish loading; layout not started')
  window.__layout?.stop()
  const h = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v); e.append(...kids.flat().filter(k => k != null && k !== false)); return e }
  const KEY = 'signal:layout', DEF = { tight: true, fit: true, tabs: 'top', one: true, apps: [], hide: [], types: [], items: {}, side: [], seenSide: ['About the artist', 'Credits', 'Next in queue'] }
  const read = () => { try { return { ...structuredClone(DEF), ...JSON.parse(localStorage.getItem(KEY)) } } catch { return structuredClone(DEF) } }
  let S = read()
  const has = (k, v) => S[k].includes(v), flip = (k, v) => { S[k] = has(k, v) ? S[k].filter(x => x !== v) : [...S[k], v]; save() }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)) } catch {} apply(); draw() }

  // ---------- fixed parts: [id, label, selector]
  const BAR = '.main-nowPlayingBar-extraControls', NPV = '.main-nowPlayingView-container .main-actionBar-ActionBarContainer > div > div:has(> div:nth-child(2) > div:nth-child(3))'   // first child: cover or looping video, second: title and sections
  const PARTS = {
    top: [['browse', 'Browse button', '.main-globalNav-browseButtonWrapper'], ['news', 'What’s New', '.main-actionButtons button[aria-label^="What"]'], ['friends', 'Friend activity', '.main-actionButtons button:is([aria-label^="Listening act"],[aria-label^="Friend"])'], ['studio', 'Studio', '.main-actionButtons span:has(>button[aria-label="Studio"])']],
    lib: [['chips', 'Filter buttons', '.main-yourLibraryX-libraryContainer .search-searchCategory-contentArea'], ['find', 'Search and sort row', '.main-yourLibraryX-rootListHeader, .main-yourLibraryX-libraryFilter'], ['second', 'Second line of text', '.main-yourLibraryX-libraryRootlist [class*="list-row__column"] > div:has(>[id^="listrow-subtitle"])'], ['libhead', 'Title and Create button', null]],
    side: [['cover', 'Cover art or video', NPV + ' > div:first-child']],
    bar: [['speed', 'Speed', '#sig-speed-btn'], ['chip', 'Sound quality', '#sig-chip'], ['lyrics', 'Lyrics', BAR + ' [data-testid="lyrics-button"],#sig-lyrics-btn'], ['queue', 'Queue', BAR + ' > div:has([data-testid="control-button-queue"])'], ['device', 'Connect to a device', BAR + ' > span'], ['volume', 'Volume', BAR + ' [data-testid="volume-bar"]'], ['mini', 'Miniplayer', BAR + ' [data-testid="pip-toggle-button"]'], ['full', 'Full screen', BAR + ' [data-testid="fullscreen-mode-button"]']],
    list: [['mine', 'My lifetime plays', '[data-fm]::before, [data-fm]::after, [data-fm-head]::after']],
  }
  const TYPES = [['playlist', 'Playlists', ['playlist']], ['folder', 'Folders', ['folder']], ['artist', 'Artists', ['artist']], ['album', 'Albums', ['album', 'pre-release-album']], ['show', 'Podcasts', ['show', 'your-episodes']], ['book', 'Audiobooks', ['audiobook']]]

  // ---------- library list. Only the sidebar's own unfiltered list is trimmed, so search, filters and other tabs still see everything.
  const L = P.LibraryAPI, real = L.getContents; let lib = { n: {}, names: new Map() }
  const plain = a => a?.allAvailableConfigsProvided === true && !a.textFilter && !a.folderUri && !a.filters?.length && !a.offset
  L.getContents = async function (...args) {
    const r = await real.apply(this, args)
    try {
      if (!plain(args[0]) || !Array.isArray(r?.items)) return r
      const n = {}, names = new Map(); for (const i of r.items) { n[i.type] = (n[i.type] ?? 0) + 1; names.set(i.uri, i.name) } lib = { n, names }; if (panel) setTimeout(draw)
      const off = new Set(TYPES.filter(t => has('types', t[0])).flatMap(t => t[2])); if (!off.size && !Object.keys(S.items).length) return r
      const items = r.items.filter(i => !(i.uri in S.items) && (i.pinned || !off.has(i.type))); return { ...r, items, totalLength: r.totalLength - (r.items.length - items.length) }
    } catch (e) { console.warn('[layout] library list left as it was', e); return r }
  }
  const reload = () => { try { L.getEvents()._emitter.emitSync('update', {}) } catch (e) { console.warn('[layout] the library will refresh on its next change', e) } }
  const view = v => { const A = P.LocalStorageAPI; if (v == null) return A?.getItem?.('items-view') ?? 0; A.setItem('items-view', v); setTimeout(draw, 60) }
  const shut = () => (q('.Root__nav-bar')?.clientWidth ?? 0) < 100, fold = () => { q('.main-yourLibraryX-collapseButton button')?.click(); setTimeout(() => { drawTabs(true); draw() }, 350) }
  const hideItem = uri => { S.items[uri] = lib.names.get(uri) ?? 'Item'; save(); reload(); toast(`Hidden from your library: ${S.items[uri]}`) }
  let menu; try { menu = new Spicetify.ContextMenu.Item('Hide from library', u => hideItem(u[0]), u => u.length === 1 && lib.names.has(u[0]) && !(u[0] in S.items)); menu.register() } catch (e) { console.warn('[layout] no right-click item', e) }
  let toastTimer; const toast = t => { q('#sig-toast')?.remove(); clearTimeout(toastTimer); document.body.append(h('div', { id: 'sig-toast', role: 'status', textContent: t })); toastTimer = setTimeout(() => q('#sig-toast')?.remove(), 2400) }

  // ---------- tabs strip in the library column
  const ICON = { tune: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', open: '<path d="M4 5v14M9 12h11M15 7l5 5-5 5"/>', shut: '<path d="M4 5v14M20 12H9M14 7l-5 5 5 5"/>' }
  const svg = k => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`
  const APPS = (await Promise.all((Spicetify.Config.custom_apps ?? []).map(async id => { try { const j = await (await fetch(`spicetify-routes-${id}.json`)).json(), n = j.name; return { id, name: typeof n === 'string' ? n : n?.[Spicetify.Locale?.getLocale?.()] ?? n?.en ?? id, icon: j.icon ?? '', on: j['active-icon'] ?? j.icon ?? '' } } catch { return null } }))).filter(Boolean)
  // Signal's own pages share a sidebar, so the library column needs only one button for them. It returns to the page you used last.
  const OURS = ['dna', 'everynoise', 'lab', 'dj', 'space'], WAVE = on => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${on ? 3 : 2}" stroke-linecap="round"><path d="M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4"/></svg>`
  let last = localStorage.getItem('signal:last') ?? 'lab'      // the first time, the sound that is playing
  const strip = h('nav', { id: 'sig-tabs', 'aria-label': 'Your tabs' }); let stripKey = '', wasShut = null
  function drawTabs(force) {
    const nav = q('.Root__nav-bar'), here = P.History.location?.pathname ?? '', closed = shut(); if (!nav) return
    if (S.tabs === 'bar') { strip.remove(); stripKey = ''; return }
    if (strip.parentNode !== nav) nav.prepend(strip)
    const key = [here.split('/')[1], closed, S.apps, S.tabs, S.one, !!panel].join('|'); if (!force && key === stripKey) return; if (closed !== wasShut) { wasShut = closed; setTimeout(draw) } stripKey = key
    const focus = strip.contains(document.activeElement) ? document.activeElement.dataset.k : null
    const b = (k, name, html, fn, on) => { const e = h('button', { type: 'button', title: name, 'aria-label': name, onclick: fn, innerHTML: html }); e.dataset.k = k; if (on) { e.className = 'is-on'; e.setAttribute('aria-current', 'page') } return e }
    const now = here.split('/')[1], shown = APPS.filter(a => !has('apps', a.id)), ours = shown.filter(a => OURS.includes(a.id)), one = S.one && ours.length > 1; if (OURS.includes(now) && now !== last) localStorage.setItem('signal:last', last = now)
    strip.replaceChildren(one ? b('signal', 'Signal', WAVE(OURS.includes(now)), () => OURS.includes(now) || P.History.push('/' + (ours.some(a => a.id === last) ? last : ours[0].id)), OURS.includes(now)) : '', ...shown.filter(a => !one || !ours.includes(a)).map(a => { const on = here === '/' + a.id || here.startsWith(`/${a.id}/`); return b(a.id, a.name, on ? a.on : a.icon, () => P.History.push('/' + a.id), on) }),
      b('fold', closed ? 'Show library names' : 'Shrink library to icons', svg(closed ? 'open' : 'shut'), fold), b('tune', 'Customize', svg('tune'), () => toggle()))
    if (focus) q(`[data-k="${focus}"]`, strip)?.focus()
  }

  // ---------- parts Spotify doesn't name: Home sections and side panel blocks are matched by their heading
  const heading = e => q('h1,h2,h3', e)?.textContent?.trim() ?? '', mark = (e, on) => { if (on !== e.hasAttribute('data-sig-off')) e.toggleAttribute('data-sig-off', on) }
  const sideNow = () => { const col = q(NPV + ' > div:nth-child(2)'); return [...(col?.children ?? [])].slice(2).flatMap(w => [...w.children]).map(e => [e, heading(e)]).filter(x => x[1]) }
  function tag() {
    window.__colors?.mark?.()
    for (const [e, t] of sideNow()) { mark(e, has('side', t)); if (!has('seenSide', t)) { S.seenSide = [...S.seenSide, t].slice(-14); localStorage.setItem(KEY, JSON.stringify(S)); draw() } }
  }

  // ---------- styles
  const style = h('style', { id: 'sig-layout' }), CSS = `
  [data-sig-off]{display:none!important}
  .sig-tabs-in .custom-navlinks-scrollable_container{display:none!important}
  .Root__nav-bar>.main-navBar-mainNav{flex:1 1 auto;min-height:0;height:auto}
  #sig-tabs{flex:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(32px,1fr));gap:1px;padding:3px 2px;border-bottom:1px solid var(--sig-line)} .sig-tabs-low #sig-tabs{order:2;border-bottom:0;border-top:1px solid var(--sig-line)}
  #sig-tabs button{height:32px;padding:0;display:grid;place-items:center;background:none;border:0;border-radius:var(--sig-r-s,8px);color:var(--spice-subtext);cursor:pointer} #sig-tabs svg{width:20px;height:20px;display:block} #sig-tabs svg:not([fill]){fill:currentColor}
  #sig-tabs button:hover{color:var(--spice-text);background:var(--spice-highlight)} #sig-tabs .is-on{color:var(--spice-button);box-shadow:inset 0 -2px var(--spice-button)} #sig-tabs button:focus-visible,#sig-custom :focus-visible{outline:2px solid var(--spice-button);outline-offset:-2px}
  .sig-libhead .main-yourLibraryX-header:has(>.main-yourLibraryX-headerContent){display:flex!important}
  .sig-fit .main-nowPlayingView-container{max-width:max(280px,30vw)}
  #sig-custom{position:fixed;z-index:9000;right:12px;top:56px;bottom:100px;width:360px;max-width:calc(100vw - 24px);overflow:auto;background:var(--spice-main-elevated);border:1px solid var(--sig-line-strong);border-radius:var(--sig-r-s,8px);color:var(--spice-text);font-size:14px;line-height:1.4;box-shadow:var(--sig-shadow)}
  .sig-schemes{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0} .sig-schemes button{display:flex;align-items:center;gap:8px;min-width:0;min-height:36px;padding:0 8px;background:none;border:1px solid var(--sig-line-strong);border-radius:var(--sig-r-s,8px);color:var(--spice-text);font:inherit;font-size:13px;text-align:left;cursor:pointer} .sig-schemes button:hover{border-color:var(--spice-button)} .sig-schemes [aria-pressed=true]{border-color:var(--spice-button);box-shadow:inset 0 0 0 1px var(--spice-button);font-weight:600}
  #sig-custom .in .sig-more{margin:6px 0;padding:0 10px;border:0;border-radius:10px;background:var(--sig-field)} #sig-custom .in .sig-more>.sig-schemes{margin:2px 0 10px} .sig-more>summary{display:flex;align-items:center;gap:8px;padding:6px 0;font-weight:600;font-size:14px;cursor:pointer} .sig-more>summary small{color:var(--spice-subtext);font-weight:500}
  .sig-schemes i{flex:none;display:flex;width:26px;height:20px;padding:3px;border:1px solid;border-radius:var(--sig-r-s,8px)} .sig-schemes i b{flex:1} .sig-schemes span{line-height:1.15}
  #sig-custom header{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:8px;padding:12px 16px;background:var(--spice-main-elevated);border-bottom:1px solid var(--sig-line)} #sig-custom header h2{flex:1;margin:0;font-size:16px;font-weight:600}
  .sig-key{min-width:44px} .sig-more{width:100%;min-height:32px;margin-top:8px;padding:0 8px;background:var(--sig-field);color:var(--spice-text);border:0;border-radius:9px;font:inherit}
  #sig-custom details{border-bottom:1px solid var(--sig-line)} #sig-custom summary{padding:11px 16px;font-weight:600;cursor:pointer} #sig-custom .in{padding:0 16px 12px} #sig-custom p{margin:6px 0 8px;color:var(--spice-subtext);font-size:13px}
  #sig-custom .sig-row{min-height:30px} #sig-custom .sig-row>span:first-child{color:var(--spice-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap} #sig-custom .sig-row small{color:var(--spice-subtext)}
  #sig-custom .sig-sw[aria-checked=true]{background:var(--spice-button)} .sig-seg{display:flex;flex:none;border:1px solid var(--sig-line-strong);border-radius:var(--sig-r-s,8px)} .sig-seg button{padding:4px 9px;background:none;border:0;color:var(--spice-subtext);font:inherit;font-size:13px;cursor:pointer} .sig-seg button[aria-pressed=true]{background:var(--spice-button);color:var(--spice-main)}
  /*TIGHT*/`
  const body = document.body.classList
  function apply() {
    const off = Object.values(PARTS).flat().filter(p => p[2] && has('hide', p[0])).map(p => p[2])
    style.textContent = CSS.replace('/*TIGHT*/', S.tight ? TIGHT : '') + (off.length ? `\n${off.join(',')}{display:none!important}` : ''); if (!style.isConnected) document.head.append(style)
    body.toggle('sig-tabs-in', S.tabs !== 'bar'); body.toggle('sig-tabs-low', S.tabs === 'low'); body.toggle('sig-fit', S.fit); body.toggle('sig-libhead', has('hide', 'libhead')); tag(); drawTabs()
  }
  const TIGHT = `
  .Root__main-view main:not(:has([data-testid="home-page"])) .contentSpacing{padding-inline:16px}      /* Home stays exactly as Spotify lays it out */
  .main-entityHeader-container.main-entityHeader-containerNormal{height:auto!important;min-height:0!important;padding-bottom:10px!important} .main-entityHeader-containerNormal .main-entityHeader-contentWrapper{height:auto!important;padding-top:14px;align-items:flex-end}
  .main-entityHeader-containerNormal .main-entityHeader-imageContainer{width:136px!important;height:136px!important;min-width:136px} .main-entityHeader-containerNormal .main-entityHeader-headerText{height:auto!important}
  .main-entityHeader-containerNormal .main-entityHeader-title h1{font-size:clamp(24px,3vw,44px)!important}
  [data-testid="artist-page"] .main-entityHeader-container{height:clamp(190px,26vh,280px)!important} [data-testid="adaptiveEntityTitle"]>*{font-size:clamp(28px,4.8vw,68px)!important;line-height:1.1!important}
  .main-actionBar-ActionBar.contentSpacing{padding-block:10px!important}
  `

  // ---------- customize panel
  let asking = null
  /** Every command with its key. Click a key, then press the one you want; Backspace takes it away. */
  function keyBox() {
    const C = window.__signal?.commands; if (!C) return null; const all = C.all(), on = all.filter(c => c.key || c.name === asking), rest = all.filter(c => !c.key && c.name !== asking)
    const row = c => { const b = h('button', { className: 'sig-btn sig-key', type: 'button', 'aria-label': `Key for ${c.name}`, onclick: () => { asking = asking === c.name ? null : c.name; draw(); q(`[data-k="key-${CSS.escape(c.name)}"]`, panel)?.focus() }, onkeydown: e => { if (asking !== c.name || e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab') return; e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') asking = null; else if (e.key === 'Backspace') { C.setKey(c.name, ''); asking = null } else if (e.key.length === 1 && e.key !== ' ') { C.setKey(c.name, e.key.toLowerCase()); asking = null } else return; draw() } }, asking === c.name ? 'Press a key…' : c.key.toUpperCase()); b.dataset.k = 'key-' + c.name; return h('div', { className: 'sig-row' }, h('span', {}, c.name), b) }
    const more = h('select', { 'aria-label': 'Give another command a key', onchange: e => { asking = e.target.value || null; draw(); q(`[data-k="key-${CSS.escape(asking ?? '')}"]`, panel)?.focus() } }, h('option', { value: '' }, 'Give another command a key…'), ...rest.map(c => h('option', { value: c.name }, `${c.hint}: ${c.name}`))); more.className = 'sig-more'
    return { title: 'Keys', kids: [...on.map(row), more, h('p', {}, 'Click a key, then press the one you want. Backspace takes it away. The DJ tab has its own under Controls.')] }
  }
  const folds = new Map()      // which groups of color schemes are folded out
  let panel = null, open = new Set(['Colors', 'Layout', 'Library'])
  function toggle(on = !panel) { if (!on) { panel?.remove(); panel = null } else if (!panel) { window.__signal?.togglePanel(false); panel = h('div', { id: 'sig-custom', role: 'dialog', 'aria-label': 'Customize' }); document.body.append(panel); draw(); q('button', panel)?.focus() } drawTabs() }
  function draw() {
    if (!panel) return
    const at = panel.scrollTop, focus = panel.contains(document.activeElement) ? document.activeElement.dataset.k : null
    const row = (name, el, extra) => h('div', { className: 'sig-row' }, h('span', { title: name }, name, extra && h('small', {}, ' ' + extra)), el)
    const sw = (k, name, on, fn, extra) => { const b = h('button', { className: 'sig-sw', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': k === 'one' || k === 'fill' ? name : `Show ${name}`, onclick: fn }); b.dataset.k = k; return row(name, b, extra) }
    const seg = (name, opts, cur, fn) => row(name, h('div', { className: 'sig-seg', role: 'group', 'aria-label': name }, opts.map(([v, t]) => { const b = h('button', { type: 'button', 'aria-pressed': String(v === cur), onclick: () => fn(v) }, t); b.dataset.k = name + v; return b })))
    const parts = g => PARTS[g].map(([id, name]) => { const inv = id === 'libhead'; return sw(id, name, inv ? has('hide', id) : !has('hide', id), () => flip('hide', id)) }), named = (k, list) => list.map(t => sw(k + t, t, !has(k, t), () => flip(k, t)))
    const box = (title, ...kids) => { const d = h('details', { open: open.has(title) }, h('summary', {}, title), h('div', { className: 'in' }, ...kids)); d.addEventListener('toggle', () => d.open ? open.add(title) : open.delete(title)); return d }
    const wave = (() => { try { return JSON.parse(localStorage.getItem('signal:wave')) ?? true } catch { return true } })(), hid = Object.entries(S.items), btn = (k, t, fn) => { const b = h('button', { className: 'sig-btn', type: 'button', onclick: fn }, t); b.dataset.k = k; return b }
    const C = window.__colors, colorBox = () => { if (!C) return null; const s = C.state(), tint = !!window.__lab?.store?.get('tint', false)
      return box('Colors', seg('Mode', [['light', 'Light'], ['dark', 'Dark'], ['black', 'Black']], s.mode, v => C.set({ mode: v })), seg('Panels', [['glass', 'Glass'], ['solid', 'Solid']], s.look, v => C.set({ look: v })), seg('Text in Signal’s pages', [[1, 'A'], [1.15, 'A+'], [1.3, 'A++'], [1.5, 'A+++']], s.text, v => C.set({ text: v })), h('p', {}, 'Black turns off the pixels of an OLED screen. To make all of Spotify larger, press Cmd and +.'),
        sw('fill', 'Fill the background with color', !!s.fill, () => C.set({ fill: !s.fill })),
        ...[...new Set(C.list.map(p => p.group))].map((g, n, all) => { const l = C.list.filter(p => p.group === g), grid = h('div', { className: 'sig-schemes', role: 'group', 'aria-label': all.length > 1 ? g : 'Color scheme' }, l.map(p => { const w = C.swatch(p.id), b = h('button', { type: 'button', 'aria-pressed': String(p.id === s.scheme), onclick: () => C.set({ scheme: p.id }) }, h('i', { 'aria-hidden': 'true', style: `background:${w.bg};border-color:${w.line}` }, w.stripes.map(c => h('b', { style: `background:${c}` }))), h('span', {}, p.name)); b.dataset.k = 'scheme' + p.id; return b })); if (all.length < 2) return grid; const d = h('details', { className: 'sig-more', open: folds.get(g) ?? l.some(p => p.id === s.scheme) }, h('summary', {}, g, h('small', {}, String(l.length))), grid); d.addEventListener('toggle', () => folds.set(g, d.open)); return d }),
        sw('stripes', 'Colored stripes on the waveform', s.stripes, () => C.set({ stripes: !s.stripes })), window.__lab?.tint && sw('tint', 'Accent from album art', tint, () => { window.__lab.tint(!tint); C.repaint(); draw() })) }
    panel.replaceChildren(
      h('header', {}, h('h2', {}, 'Customize'), btn('reset', 'Reset layout', () => { const seen = S.seenSide; S = structuredClone(DEF); S.seenSide = seen; localStorage.setItem('signal:wave', 'true'); dispatchEvent(new Event('signal:wave')); view(0); save(); reload(); toast('Layout reset') }), btn('close', 'Close', () => toggle(false))),
      colorBox(),
      box('Layout', seg('Spacing', [[true, 'Tight'], [false, 'Spotify’s']], S.tight, v => { S.tight = v; save() }), seg('Now playing panel', [[true, 'Fit window'], [false, 'My width']], S.fit, v => { S.fit = v; save() }), seg('Tabs', [['top', 'Above library'], ['low', 'Below'], ['bar', 'Top bar']], S.tabs, v => { S.tabs = v; save() })),
      ...[keyBox(), window.__space?.customize?.({ h, sw, seg, btn, draw })].flat().filter(Boolean).map(k => box(k.title, ...k.kids)), box('Library', seg('Width', [[false, 'Names'], [true, 'Icons only']], shut(), v => v !== shut() && fold()), seg('Rows', [[0, 'List'], [2, 'Compact'], [1, 'Grid'], [3, 'Small grid']], view(), v => view(v)),
        TYPES.map(([id, name, ts]) => sw('t' + id, name, !has('types', id), () => { flip('types', id); reload() }, ts.reduce((s, t) => s + (lib.n[t] ?? 0), 0).toLocaleString())), h('p', {}, 'Pinned items always stay. Hidden items still show up when you search your library or pick a filter.'), parts('lib'),
        h('p', {}, hid.length ? 'Hidden one by one:' : 'To hide a single item, right-click it and choose “Hide from library”.'), hid.map(([u, n]) => row(n, btn('u' + u, 'Show', () => { delete S.items[u]; save(); reload() })))),
      box('Your tabs', sw('one', 'One button for all of Signal', S.one, () => { S.one = !S.one; save() }), APPS.filter(a => !S.one || !OURS.includes(a.id)).map(a => sw('a' + a.id, a.name, !has('apps', a.id), () => flip('apps', a.id))), S.tabs === 'bar' && h('p', {}, 'These switches work when tabs are above or below the library.')),
      box('Now playing panel', parts('side'), named('side', S.seenSide)), box('Top bar', parts('top')),
      box('Player bar', sw('wave', 'Waveform', wave, () => { localStorage.setItem('signal:wave', String(!wave)); dispatchEvent(new Event('signal:wave')); draw() }), parts('bar')), box('Pages', parts('list')))
    panel.scrollTop = at; if (focus) qa('[data-k]', panel).find(e => e.dataset.k === focus)?.focus()
  }
  const onKey = e => { if (e.key === 'Escape' && panel) { e.stopPropagation(); toggle(false) } }
  window.addEventListener('keydown', onKey, true); window.addEventListener('signal:colors', draw)
  // Side panel blocks arrive bit by bit, so watch for them. Several changes in a row are handled once.
  let wait = 0; const soon = () => { if (!wait && !document.hidden) wait = setTimeout(() => { wait = 0; tag(); drawTabs() }, 120) }, seenAt = () => { hook(); soon() }
  const watchSide = new MutationObserver(soon), watchNav = new ResizeObserver(soon), roots = []
  /** Spotify keeps these two boxes for its whole life; if it ever replaces one, the next page change finds the new one. */
  function hook() { const now = ['.Root__right-sidebar', '.Root__nav-bar'].map(x => q(x)); if (now.every((e, i) => e === roots[i])) return; now.forEach((e, i) => { roots[i] = e }); watchSide.disconnect(); watchNav.disconnect(); if (now[0]) watchSide.observe(now[0], { childList: true, subtree: true }); if (now[1]) watchNav.observe(now[1]) }
  hook(); document.addEventListener('visibilitychange', seenAt)
  const unlisten = P.History.listen?.(() => { seenAt(); setTimeout(seenAt, 700) })
  apply(); reload()
  window.__layout = { toggle, redraw: () => draw(), state: () => S, set: p => { S = { ...S, ...p }; save(); reload() }, hideItem, apps: APPS, stop() { clearTimeout(wait); watchSide.disconnect(); watchNav.disconnect(); document.removeEventListener('visibilitychange', seenAt); window.removeEventListener('signal:colors', draw); unlisten?.(); window.removeEventListener('keydown', onKey, true); menu?.deregister?.(); L.getContents === real || (delete L.getContents, L.getContents === real || (L.getContents = real)); toggle(false); for (const e of [strip, style]) e.remove(); for (const e of qa('[data-sig-off]')) e.removeAttribute('data-sig-off'); body.remove('sig-tabs-in', 'sig-tabs-low', 'sig-fit', 'sig-libhead') } }
})()
