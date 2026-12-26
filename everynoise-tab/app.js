// Every Noise at Once (everynoise.com, by Glenn McDonald) as a native Spotify tab.
const EN = EN_DATA.map(([name, x, y, size, color, track, eg, slug, list, rank], i) => ({ i, name, x, y, size, color, uri: 'spotify:track:' + track, eg, slug, list, rank, key: name.toLowerCase() }))
const EN_BY_TRACK = new Map(EN.map(g => [g.uri, g]))
// Colour carries extra dimensions of the sound on Every Noise, so likeness uses it as well as position.
const enRgb = g => g.rgb ??= [1, 3, 5].map(i => parseInt(g.color.slice(i, i + 2), 16) / 255)
const enDistance = (a, b) => { const p = enRgb(a), q = enRgb(b); return Math.hypot((a.x - b.x) / 1500, (a.y - b.y) / 22650, p[0] - q[0], p[1] - q[1], p[2] - q[2]) }
const EN_W = 1610, EN_H = 22710
const enSaved = (() => { try { return JSON.parse(localStorage.getItem('everynoise:view')) || {} } catch { return {} } })()

// ---------- what you know: artists from your plays and Liked Songs, matched against each genre's playlist
const EN_ENOUGH = 3, enHeat = (() => { try { return new Map(Object.entries(JSON.parse(localStorage.getItem('everynoise:heat')) || {})) } catch { return new Map() } })()
const enScan = { on: false, done: 0, note: '', tell: () => {} }
const enSaveHeat = () => { try { localStorage.setItem('everynoise:heat', JSON.stringify(Object.fromEntries(enHeat))) } catch {} }
let enMost = 1
const enLoadHeat = () => { try { enHeat.clear(); for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem('everynoise:heat')) || {})) enHeat.set(k, v) } catch {} enPeak() }
const enPeak = () => { enMost = 1; for (const h of enHeat.values()) if (h[3] > enMost) enMost = h[3] }
// Glow follows lifetime minutes when stats.fm is linked, otherwise the share of artists you know
const enWarm = g => { const h = enHeat.get(g.slug); return !h || !h[1] || !h[0] ? 0 : enMost > 1 ? Math.min(1, ((h[3] || 0) / enMost) ** .4) : Math.min(1, Math.sqrt(h[0] / h[1]) * 1.25) }
const enExplored = () => { let n = 0; for (const h of enHeat.values()) if (h[0] >= EN_ENOUGH) n++; return n }
enPeak()
async function enMeasure(g) {
  const L = window.__lab, known = await L.known(); let packed = await L.db.get('genres', g.slug)
  if (packed === undefined) {
    const c = await Spicetify.Platform.PlaylistAPI.getContents('spotify:playlist:' + g.list, { limit: 500 }), all = new Set()
    for (const t of c?.items ?? []) for (const a of t.artists ?? t.identityTrait?.contributors ?? []) { const id = a?.uri?.split(':')[2]; if (id?.length === 22) all.add(id) }
    packed = [...all].join(''); await L.db.set('genres', g.slug, packed)
  }
  const h = L.score(packed, known); enHeat.set(g.slug, h); if (h[3] > enMost) enMost = h[3]; return h
}
async function enRunScan() {
  if (enScan.on) { enScan.on = false; return }
  enScan.on = true; enScan.done = 0; enScan.note = 'Reading your listening…'; enScan.tell(); let fails = 0
  let have = new Set(); const fresh = g => have.has(g.slug), queue = []
  try {
    have = new Set(await window.__lab.db.keys('genres')); await window.__lab.known(); [...EN].sort((a, b) => b.size - a.size).forEach(g => queue.push(g))
    const work = async () => { while (enScan.on && queue.length) { const g = queue.shift(); if (fresh(g)) continue
      try { await enMeasure(g); fails = 0; have.add(g.slug) } catch { if (++fails > 8) { enScan.on = false; enScan.note = 'Spotify stopped answering. Try again later.' } }
      enScan.done++; if (enScan.done % 10 === 0) { enScan.note = `Checked ${enScan.done} genres`; enSaveHeat(); enScan.tell() } if (!document.hidden) await new Promise(r => setTimeout(r, 120)) } } // timers crawl while the window is covered; requests alone pace it then
    await Promise.all([work(), work(), work()])
  } finally { if (!/stopped/.test(enScan.note)) enScan.note = ''; enScan.on = false; enSaveHeat(); enScan.tell() }
}

function enMount(section) {
  const home = section.closest('.Root__main-view'), outer = home ? document.createElement('section') : section; if (home) { outer.className = 'sig-app sig-lift'; outer.setAttribute('aria-label', 'Genre map'); home.append(outer) }      // beside Spotify's scroll area (see src/app/ui.mjs, lift)
  const root = document.createElement('div'), head = document.createElement('header'), h1 = document.createElement('h1'); root.className = 'en-root'; head.className = 'sig-head'; h1.textContent = 'Genre map'; outer.replaceChildren(root); let unnav = null; const front = () => { unnav ??= window.__space?.nav(outer, 'everynoise') }; front(); window.addEventListener('signal:space-ready', front)
  const P = Spicetify.Platform, el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e }
  const button = (text, label, fn, cls = '') => { const b = el('button', 'en-btn ' + cls, text); b.type = 'button'; if (label) { b.title = label; b.setAttribute('aria-label', label) } b.onclick = fn; return b }
  const bar = el('div', 'en-bar'), box = el('div', 'en-search'), input = el('input'), drop = el('div', 'en-drop'), scroll = el('div', 'en-scroll'), map = el('div', 'en-map'), card = el('div', 'en-card')
  let heat = !!enSaved.heat, sizedFor = 0, zoom = 1, selected = EN[enSaved.genre] ?? null, playing = null, hits = [], hit = 0, frame = 0; const live = new Map()

  const fit = () => Math.max(.8, (scroll.clientWidth || EN_W) / EN_W)
  function draw() {
    frame = 0
    const top = scroll.scrollTop / zoom - 1200, end = top + scroll.clientHeight / zoom + 2400
    let a = 0, b = EN.length; while (a < b) { const m = (a + b) >> 1; EN[m].y < top ? a = m + 1 : b = m }
    const keep = new Set(), add = document.createDocumentFragment()
    for (let i = a; i < EN.length && EN[i].y < end; i++) {
      keep.add(i); if (live.has(i)) continue
      const g = EN[i], n = el('button', 'en-genre', g.name); n.type = 'button'; n.dataset.i = i; n.title = g.eg
      n.style.cssText = `left:${g.x * zoom}px;top:${g.y * zoom}px;font-size:${14 * g.size / 100 * zoom}px;--c:${g.color}`
      mark(n, g); live.set(i, n); add.append(n)
    }
    for (const [i, n] of live) if (!keep.has(i)) { n.remove(); live.delete(i) }
    map.append(add)
  }
  // ---- what the glow shows. The numbers come from the music engine (signal-core.js); without it the older minutes view still works.
  const VIEWS = { minutes: ['Minutes', d => d.min, 'log', 'Time with each genre’s artists'], coverage: ['Coverage', (d, i) => d.known[i] / d.size[i], 'root', 'Share of the genre’s artists you know'], plays: ['Plays', d => d.plays, 'log', 'Number of plays'], familiar: ['Familiarity', (d, i) => d.known[i] ? d.plays[i] / d.known[i] : NaN, 'log', 'Plays per artist you know'], obscure: ['Obscurity', d => d.obscurity, 'line', 'Strong: hardly anyone plays it'], found: ['Discovery date', d => d.found, 'line', 'Strong: found recently'], like: ['Similarity', null, 'line', 'Closeness to the genre you selected'], variety: ['Variety', d => d.eff, 'log', 'How many artists you really spread your time over'] }
  const LEVELS = [['', 'Any level'], ['0.1', 'Bronze: 10%'], ['0.25', 'Silver: 25%'], ['0.5', 'Gold: 50%'], ['0.75', 'Platinum: 75%'], ['0.9', 'Master: 90%'], ['1', 'Completionist: 100%'], ['next', 'Almost at the next level']]
  let view = VIEWS[enSaved.view] ? enSaved.view : 'minutes', data = null, strong = null, near = null; const show = { which: 'all', size: 0, rank: 0, known: 0, level: '', ...enSaved.show }
  const engine = () => window.__sig?.call, share = i => data.size[i] ? data.known[i] / data.size[i] : NaN
  /** Turns the chosen measure into a glow of 0 to 1 per genre. Genres without a value get none. */
  function weigh() {
    strong = null; if (!data) return
    if (view === 'like') { strong = near && Float32Array.from(near, v => v ?? 0); return }
    const [, get, scale] = VIEWS[view], all = get.length === 1 ? get(data) : null, raw = Float64Array.from(EN, (g, i) => all ? all[i] : get(data, i)), use = raw.filter(v => v > 0 && Number.isFinite(v)); if (!use.length) return
    const lo = view === 'found' ? Math.min(...use) : 0, hi = Math.max(...use), f = { log: v => Math.log1p(v) / Math.log1p(hi), root: v => Math.sqrt(v / hi), line: v => (v - lo) / (hi - lo || 1) }[scale]; strong = Float32Array.from(raw, v => v > 0 && Number.isFinite(v) ? Math.max(0.06, view === 'minutes' || view === 'plays' ? f(v) ** 2.2 : f(v)) : 0)
  }
  const warm = g => strong ? strong[g.i] : data && view === 'like' ? 0 : enWarm(g)
  const passes = g => { const i = g.i; if (show.rank && !(g.rank <= show.rank)) return false; if (!data) return true; if (show.size && !(data.size[i] >= show.size)) return false; const k = data.known[i]; if (k < show.known || (show.which === 'known' && !k) || (show.which === 'new' && k)) return false; if (!show.level) return true; const s = share(i); return show.level === 'next' ? data.size[i] >= 20 && k >= 3 && [0.1, 0.25, 0.5, 0.75, 0.9, 1].some(t => { const m = Math.ceil(data.size[i] * t) - k; return m > 0 && m <= Math.max(1, data.size[i] * 0.02) }) : s >= +show.level }
  async function readData() { if (data || !engine()) return; try { const d = await engine()('genres', {}), at = new Map(d.slugs.map((s, i) => [s, i])), col = k => Float64Array.from(EN, g => d[k][at.get(g.slug)] ?? NaN); if (!root.isConnected) return; data = Object.fromEntries(['known', 'size', 'min', 'plays', 'eff', 'obscurity', 'found'].map(k => [k, col(k)])); weigh(); paintHeat() } catch { /* the older minutes view stays */ } }
  async function readNear() { if (view !== 'like' || !selected || !engine()) return; try { const r = await engine()('genreLike', { slug: selected.slug }), at = new Map(r.map(([s, v]) => [s, v])); near = EN.map(g => at.get(g.slug) ?? 0); weigh(); paintHeat() } catch { near = null } }
  /** Genres you haven't explored have nothing to glow with, so when only those are shown they all stay readable. */
  const plain = () => show.which === 'new' && view !== 'obscure' && view !== 'like'
  const mark = (n, g) => { const w = heat ? plain() ? .6 : warm(g) : 0; if (heat) n.style.setProperty('--h', Math.round(w * 100) + '%'); n.classList.toggle('is-off', heat && !passes(g)); n.classList.toggle('is-warm', w > 0); n.classList.toggle('is-on', g === selected); n.classList.toggle('is-playing', g === playing) }
  const remark = () => live.forEach((n, i) => mark(n, EN[i]))
  const later = () => { frame ||= requestAnimationFrame(draw) }
  function setZoom(z, cx = scroll.clientWidth / 2, cy = scroll.clientHeight / 2) {
    z = Math.min(3, Math.max(.5, z)); const x = (scroll.scrollLeft + cx) / zoom, y = (scroll.scrollTop + cy) / zoom
    zoom = z; map.style.width = EN_W * z + 'px'; map.style.height = EN_H * z + 'px'; live.forEach(n => n.remove()); live.clear()
    scroll.scrollLeft = x * z - cx; scroll.scrollTop = y * z - cy; draw(); if (sizedFor) enSaved.zoom = z
  }
  const goTo = g => { scroll.scrollTo({ left: g.x * zoom - scroll.clientWidth / 2, top: g.y * zoom - scroll.clientHeight / 2 }); select(g) }

  const say = t => { const s = card.querySelector('.en-status'); if (s) s.textContent = t }
  const attempt = async (fn, ok) => { try { await fn(); if (ok) say(ok) } catch (e) { console.warn('[everynoise]', e); say('Spotify couldn’t do that') } }
  const play = uri => attempt(() => P.PlayerAPI.play({ uri }, {}, {}))
  function sample(g) {
    const s = P.PlayerAPI._state
    if (s?.item?.uri === g.uri) return attempt(() => s.isPaused ? P.PlayerAPI.resume() : P.PlayerAPI.pause())
    return play(g.uri)
  }
  function select(g) {
    selected = g; enSaved.genre = g?.i; if (heat && view === 'like') readNear(); remark(); card.replaceChildren(); card.hidden = !g; if (!g) return
    const head = el('div', 'en-head'), name = el('h2', '', g.name); name.style.setProperty('--c', g.color)
    head.append(name, button('×', 'Close', () => select(null), 'en-x'))
    const acts = el('div', 'en-acts')
    acts.append(button('Play sample', g.eg, () => sample(g), 'en-main'), button('Queue sample', 'Add the sample track to your queue', () => attempt(() => P.PlayerAPI.addToQueue([{ uri: g.uri }]), 'Added to queue')))
    if (g.list) acts.append(button('Play genre', `Play The Sound of ${g.name}`, () => play('spotify:playlist:' + g.list)), button('Open playlist', `The Sound of ${g.name}`, () => P.History.push('/playlist/' + g.list)))
    acts.append(button('More songs', 'Search Spotify for songs in this genre', () => P.History.push(`/search/${encodeURIComponent(`genre:"${g.name}"`)}/tracks`)))
    const near = el('div', 'en-near'); near.append(el('span', '', 'Similar'))
    EN.filter(o => o !== g).map(o => [enDistance(g, o), o]).sort((a, b) => a[0] - b[0]).slice(0, 8).forEach(([, o]) => { const b = button(o.name, o.eg, () => goTo(o), 'en-chip'); b.style.setProperty('--c', o.color); near.append(b) })
    const web = el('a', 'en-web', 'everynoise.com ↗'); web.href = `https://everynoise.com/engenremap-${g.slug}.html`; web.target = '_blank'; web.rel = 'noopener'
    const foot = el('div', 'en-foot'), status = el('span', 'en-status'); status.setAttribute('aria-live', 'polite'); foot.append(status, web)
    const know = el('p', 'en-know'), tellKnow = h => { know.textContent = !h ? 'Checking how much of it you know…' : h[1] ? `You know ${h[0]} of ${h[1]} artists here (${Math.round(h[0] / h[1] * 100)}% complete)${h[3] ? ` · ${h[3].toLocaleString()} lifetime minutes with them` : ''}` : '' }
    tellKnow(enHeat.get(g.slug)); if (!enHeat.has(g.slug)) enMeasure(g).then(h => { enSaveHeat(); if (selected === g) tellKnow(h); if (heat) paintHeat() }).catch(() => { know.textContent = '' })
    card.append(head, el('p', 'en-eg', g.eg), know, acts, near, foot)
  }

  function search() {
    const q = input.value.trim().toLowerCase(); hit = 0
    hits = q ? EN.filter(g => g.key.includes(q)).sort((a, b) => (b.key === q) - (a.key === q) || b.key.startsWith(q) - a.key.startsWith(q) || b.size - a.size || a.key.length - b.key.length).slice(0, 9) : []
    drop.replaceChildren(...hits.map((g, i) => { const b = button(g.name, g.eg, () => pick(i), 'en-hit'); b.style.setProperty('--c', g.color); return b })); if (q && !hits.length) drop.append(el('div', 'en-none', 'No genre with that name'))
    drop.hidden = !q; point()
  }
  const point = () => [...drop.children].forEach((b, i) => b.classList.toggle('is-hit', i === hit))
  const pick = i => { const g = hits[i]; if (!g) return; input.value = ''; search(); input.blur(); goTo(g) }
  input.type = 'search'; input.placeholder = `Search ${EN.length.toLocaleString()} genres`; input.setAttribute('aria-label', 'Search genres'); input.oninput = search
  input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') pick(hit); else if (e.key === 'Escape') { input.value = ''; search(); input.blur() } else if (/^Arrow(Down|Up)$/.test(e.key) && hits.length) { e.preventDefault(); hit = (hit + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; point() } }
  box.append(input, drop); drop.hidden = true
  const now = button('♫ Now playing', 'Show the genre you are hearing', () => playing && goTo(playing)); now.hidden = true
  bar.append(box, button('Surprise me', 'Jump to a random genre', () => goTo(EN[Math.floor(Math.random() * EN.length)])), now, el('span', 'en-gap'), button('−', 'Zoom out', () => setZoom(zoom / 1.2), 'en-sq'), button('Fit', 'Fit to width', () => setZoom(fit())), button('+', 'Zoom in', () => setZoom(zoom * 1.2), 'en-sq'))
  map.onclick = e => { const n = e.target.closest('.en-genre'); if (n) { const g = EN[n.dataset.i]; select(g); sample(g) } }
  const remember = () => Object.assign(enSaved, { zoom, x: scroll.scrollLeft / zoom, y: scroll.scrollTop / zoom, genre: selected?.i })
  scroll.onscroll = () => { later(); if (root.isConnected) remember() }
  const wheel = e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = scroll.getBoundingClientRect(); setZoom(zoom * Math.exp(-e.deltaY / 200), e.clientX - r.x, e.clientY - r.y) }
  scroll.addEventListener('wheel', wheel, { passive: false })
  // ---- heat view: warm genres on the map, plus a strip showing the whole map at once
  const strip = el('canvas', 'en-strip'), info = el('div', 'en-heat'), total = el('b'), sub = el('span'), scan = button('', '', () => enRunScan()), heatBtn = button('My listening', 'Show which genres you know', () => { heat = !heat; enSaved.heat = heat; paintHeat() })
  strip.title = 'The whole map. Click to jump.'; const pickBox = (label, list, value, fn) => { const s = el('select', 'en-select'); s.setAttribute('aria-label', label); s.title = label; for (const [v, t] of list) { const o = el('option', '', t); o.value = v; o.selected = String(v) === String(value); s.append(o) } s.onchange = () => { fn(s.value); enSaved.view = view; enSaved.show = show; weigh(); paintHeat() }; return s }
  const tools = el('div', 'en-tools'); tools.append(pickBox('The glow shows', Object.entries(VIEWS).map(([k, v]) => [k, 'Glow: ' + v[0].toLowerCase()]), view, v => { view = v; if (v === 'like') { near = null; readNear() } }), pickBox('Which genres', [['all', 'All genres'], ['known', 'Explored'], ['new', 'Unexplored']], show.which, v => { show.which = v }), pickBox('Completion level', LEVELS, show.level, v => { show.level = v }), pickBox('Artists on the list', [[0, 'Any size'], [20, '20+ artists'], [50, '50+ artists'], [100, '100+ artists'], [300, '300+ artists']], show.size, v => { show.size = +v }), pickBox('Artists you know', [[0, 'Any known'], [3, 'Know 3+'], [10, 'Know 10+'], [50, 'Know 50+']], show.known, v => { show.known = +v }), pickBox('Popularity', [[0, 'Any popularity'], [500, 'Top 500'], [2000, 'Top 2,000']], show.rank, v => { show.rank = +v }), button('Paths, black hole and more', 'Opens Genres in Music DNA', () => { window.__dnaGo = { page: 'genres', args: selected ? { slug: selected.slug } : undefined }; P.History.push('/dna') })); info.append(total, sub, scan, tools)
  function paintHeat() {
    root.classList.toggle('is-heat', heat); heatBtn.setAttribute('aria-pressed', heat); strip.hidden = info.hidden = !heat; remark(); if (!heat) return
    if (!data) readData(); const some = data && (show.which !== 'all' || show.level || show.size || show.known || show.rank); const n = enExplored(); total.textContent = `${(n / EN.length * 100).toFixed(1)}% explored`; sub.textContent = enScan.note || (enHeat.size ? `${n.toLocaleString()} of ${EN.length.toLocaleString()} genres where you know ${EN_ENOUGH} or more artists. ${enHeat.size.toLocaleString()} checked so far.` : 'Match your lifetime listening to every genre. Takes about 15 minutes and can run while you do other things.'); scan.textContent = enScan.on ? 'Pause' : enHeat.size ? 'Check more' : 'Start'; scan.hidden = !enScan.on && enHeat.size >= EN.length; if (data && !enScan.on) sub.textContent = `${VIEWS[view][3]}.${view === 'like' && !selected ? ' Click a genre first.' : ''} ${some ? `${EN.filter(passes).length.toLocaleString()} genres fit your filters.` : `${n.toLocaleString()} of ${EN.length.toLocaleString()} genres with ${EN_ENOUGH} or more artists you know.`}`
    const d = devicePixelRatio || 1, W = strip.clientWidth, H = strip.clientHeight; if (!W) return; strip.width = W * d; strip.height = H * d; const c = strip.getContext('2d'); c.scale(d, d); const hot = getComputedStyle(document.documentElement).getPropertyValue('--spice-button').trim() || '#ffb24a'
    const pale = document.documentElement.classList.contains('sig-light'); c.fillStyle = pale ? '#00000018' : '#ffffff14'; for (const g of EN) c.fillRect(g.x / EN_W * W, g.y / EN_H * H, 1, 1); c.globalCompositeOperation = pale ? 'source-over' : 'lighter'
    for (const g of EN) { const w = passes(g) ? warm(g) : 0; if (!w) continue; const x = g.x / EN_W * W, y = g.y / EN_H * H, q = 5 + w * 8, a = c.createRadialGradient(x, y, 0, x, y, q); a.addColorStop(0, hot); a.addColorStop(1, 'transparent'); c.globalAlpha = (.12 + w * .6) * (pale ? .55 : 1); c.fillStyle = a; c.fillRect(x - q, y - q, q * 2, q * 2) }
  }
  strip.onclick = e => { const b = strip.getBoundingClientRect(); scroll.scrollTo({ left: (e.clientX - b.x) / b.width * EN_W * zoom - scroll.clientWidth / 2, top: (e.clientY - b.y) / b.height * EN_H * zoom - scroll.clientHeight / 2 }) }
  enScan.tell = () => { if (root.isConnected) paintHeat() }
  const recounted = () => { enLoadHeat(); if (heat) paintHeat() }; window.addEventListener('lab:recount', recounted); window.addEventListener('signal:colors', paintHeat)
  bar.children[1].after(heatBtn)
  const hintY = el('span', 'en-axis', '↑ mechanical, electric   ↓ organic   ← dense, atmospheric   → spiky, bouncy')
  scroll.append(map); head.append(h1, bar); root.replaceChildren(head, info, scroll, hintY, strip, card); window.__space?.at('everynoise', '')

  const main = outer.closest('.Root__main-view') ?? outer.parentElement
  const size = () => { root.style.height = `calc(${main.clientHeight}px / var(--sig-text, 1))`; if (heat) paintHeat(); if (Math.abs(scroll.clientWidth - sizedFor) > 40) { const first = !sizedFor; sizedFor = scroll.clientWidth; if (!first || !enSaved.zoom) return setZoom(fit()) } later() }
  zoom = enSaved.zoom || 1; root.style.height = `calc(${main.clientHeight}px / var(--sig-text, 1))`; const { x: x0 = 0, y: y0 = 0 } = enSaved; setZoom(enSaved.zoom || fit()); scroll.scrollTo(x0 * zoom, y0 * zoom); remember(); select(selected); draw(); paintHeat()
  const ro = new ResizeObserver(size); ro.observe(main)
  const tick = () => { const s = P.PlayerAPI?._state, g = s?.item && !s.isPaused ? EN_BY_TRACK.get(s.item.uri) ?? null : null; if (g !== playing) { playing = g; now.hidden = !g; remark() } }
  // Frames stop while the window is covered, so also catch up on a timer and when it reappears.
  let drawnAt = -1; const catchUp = () => { if (Math.abs(scroll.scrollTop - drawnAt) > 200) { drawnAt = scroll.scrollTop; cancelAnimationFrame(frame); draw() } }
  document.addEventListener('visibilitychange', catchUp)
  tick(); const events = P.PlayerAPI?._events; events?.addListener('update', tick)
  return () => {
    unnav?.(); if (home) outer.remove(); window.removeEventListener('signal:space-ready', front); enScan.tell = () => {}; window.removeEventListener('lab:recount', recounted); window.removeEventListener('signal:colors', paintHeat); events?.removeListener('update', tick); document.removeEventListener('visibilitychange', catchUp); ro.disconnect(); cancelAnimationFrame(frame); scroll.removeEventListener('wheel', wheel)
    try { localStorage.setItem('everynoise:view', JSON.stringify(enSaved)) } catch {}
  }
}
function EveryNoise() {
  const R = Spicetify.React, ref = R.useRef(null)
  R.useLayoutEffect(() => enMount(ref.current), [])
  return R.createElement('section', { className: 'sig-app', ref, 'aria-label': 'Every Noise at Once' })
}
const render = () => Spicetify.React.createElement(EveryNoise)
