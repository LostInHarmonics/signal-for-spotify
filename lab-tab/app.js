// Lab: live sound, parametric EQ, keys, colours and listening history. The always-on half is signal-lab.js.
const LAB_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const labCamelot = (k, major) => ((major ? k : (k + 3) % 12) * 7 + 7) % 12 + 1
const labKey = (k, major) => `${LAB_NAMES[k]} ${major ? 'major' : 'minor'}`
const LAB_FP = null /*FINGERPRINT*/
let labPage = 'live'; const labAsked = () => { try { const p = JSON.parse(localStorage.getItem('lab:open')); localStorage.removeItem('lab:open'); return p } catch { return null } }
const labHist = [] // the last ten minutes of loudness, kept while you move between Lab pages
function labMount(section) {
  // Beside Spotify's scroll area, not inside it: its scrollbar would measure the page again for every moving meter (see src/app/ui.mjs, lift)
  const home = section.closest('.Root__main-view'), outer = home ? document.createElement('section') : section; if (home) { outer.className = 'sig-app sig-lift'; outer.setAttribute('aria-label', 'Lab'); home.append(outer) }
  const root = document.createElement('div'); root.className = 'lab-root'; outer.replaceChildren(root)
  const P = Spicetify.Platform, L = window.__lab, S = () => window.__signal
  const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k === 'class' ? e.className = v : k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e ? e[k] = v : e.setAttribute(k, v); e.append(...kids.flat().filter(x => x != null && x !== false)); return e }
  const svg = (tag, props, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : e.setAttribute(k, v); e.append(...kids); return e }
  const btn = (text, fn, extra = {}) => el('button', { class: 'lab-btn', type: 'button', onclick: fn, ...extra }, text)
  // The graphs ask for colors on every frame. Asking the browser makes it recheck the whole page's styles, so answers are kept until the colors change.
  const shades = new Map(), forget = () => shades.clear(), css = n => { let v = shades.get(n); if (v === undefined) shades.set(n, v = getComputedStyle(document.documentElement).getPropertyValue(n).trim()); return v }, SHADES = ['signal:colors', 'signal:tint']
  const toggle = (label, on, fn) => el('button', { class: 'lab-sw', type: 'button', role: 'switch', 'aria-checked': String(on), onclick: fn }, el('i'), label)
  const card = (title, ...kids) => el('section', { class: 'lab-card' }, el('h2', {}, title), ...kids), area = (n, c) => { c.style.gridArea = c.dataset.area = n; return c }
  const note = t => el('p', { class: 'lab-note' }, t)
  const slider = (label, min, max, step, value, fmt, fn, zero = 0) => { const out = el('b', {}, fmt(value)), i = el('input', { type: 'range', min, max, step, value, 'aria-label': label, oninput: () => { out.textContent = fmt(+i.value); fn(+i.value) }, ondblclick: () => { i.value = zero; out.textContent = fmt(zero); fn(zero) } }); i.set = v => { if (Math.abs(+i.value - v) > step / 2) i.value = v; setText(out, fmt(v)) }; const r = el('label', { class: 'lab-slide' }, el('span', {}, label), i, out); r.input = i; return r }
  const canvas = (h, label) => el('canvas', { class: 'lab-canvas', style: `min-height:${h}px`, role: 'img', 'aria-label': label })
  const fit = c => { const d = devicePixelRatio || 1, w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (w && (c.width !== w || c.height !== h)) { c.width = w; c.height = h } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); return [g, c.clientWidth, c.clientHeight, d] }
  if (!L) { root.replaceChildren(note('Lab is still starting. Open this tab again in a moment.')); return () => {} }
  const head = el('header', { class: 'sig-head' }), body = el('div', { class: 'lab-body' }); root.replaceChildren(head, body)
  let live = () => {}, gone = false, undo = [], last = 0
  /** True at most once every `ms`: for things on a page that need not follow every reading. */
  const due = ms => { const t = performance.now(); return t - last >= ms && (last = t, true) }
  const sgn = (v, d = 1) => (v > 0 ? '+' : '') + v.toFixed(d)
  const fx = f => Math.log(f / 20) / Math.log(1000), xf = x => 20 * 1000 ** x

  const X = L.logic, modern = () => L.helper >= 2, OLD_NOTE = 'Signal Audio is an older version, so only the basic graphs work. Run audio-helper/install.sh to update it.'
  function helperBar() {
    const text = el('span'), bar = el('div', { class: 'lab-helper' }, text)
    bar.update = () => { const d = L.data, ok = L.link === 'on' && d?.spec, old = ok && !modern() ? ` ${OLD_NOTE}` : ''; const msg = (ok ? (d.flow ? `${d.on ? 'Processing' : 'Listening'} at ${d.fs / 1000} kHz.` : `Ready. Play something to see it here.`) : L.link === 'on' ? d?.status ?? 'Starting' : 'Signal Audio isn’t running. Open it from the Applications folder in your home folder, and this page will connect by itself.') + old; setText(text, msg) }
    bar.update(); return bar
  }
  /** Writes only what changed, and into the text that is already there: replacing it would make the browser recheck the styles of the whole window. */
  function setText(e, t) { const n = e.firstChild; if (n && n === e.lastChild && n.nodeType === 3) { if (n.data !== t) n.data = t } else if (e.textContent !== t) e.textContent = t }
  const setMark = (e, k, v) => { v = String(!!v); if (e.getAttribute(k) !== v) e.setAttribute(k, v) }
  /** One button instead of two: pressed while you hear the original. */
  const compare = (get, put) => { const b = btn('Hear the original', () => put(!get()), { title: 'Switches everything on this page off for a moment, to compare' }); b.draw = () => setMark(b, 'aria-pressed', get()); b.draw(); return b }
  const more = (name, ...kids) => el('details', { class: 'lab-moreless' }, el('summary', {}, name), ...kids), threes = (...cols) => el('div', { class: 'lab-threes' }, cols.map(c => el('div', { class: 'lab-stack' }, c)))
  const pick = (label, value, options, fn) => el('label', { class: 'lab-pick' }, el('span', {}, label), el('select', { 'aria-label': label, onchange: e => fn(options[e.target.selectedIndex][0]) }, options.map(([v, t]) => el('option', { selected: v === value }, t))))
  const choice = (label, value, options, fn) => { const box = el('div', { class: 'lab-seg', role: 'group', 'aria-label': label }), draw = v => box.replaceChildren(...options.map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(k === v), onclick: () => { draw(k); fn(k) } }, t))); draw(value); return box }
  const HERTZ = [[50, '50'], [100, '100'], [500, '500'], [1000, '1k'], [5000, '5k'], [10000, '10k']]

  // ---------- Sound. Levels are dBFS (0 = the loudest digital level); between-sample peaks are dBTP; loudness is LUFS; differences in loudness are LU.
  const SOUND = { view: 'both', time: 'gram', fft: 8192, window: 'hann', smooth: 0, average: 0, fall: 0, hold: 1000, span: 2, tools: false }
  function live0() {
    const o = { ...SOUND, ...L.store.get('sound', {}) }, bar = helperBar(), spec = canvas(150, 'Frequency spectrum'), gram = canvas(130, 'Spectrogram'), loud = canvas(80, 'Loudness over time, with clipping marked'), dyn = canvas(80, 'Crest factor over time'), scope = canvas(120, 'Stereo picture: up is the middle, left and right lean to the sides'), vals = {}
    const tile = (id, name, unit, why) => el('div', { class: 'lab-tile', title: why }, el('span', {}, name), vals[id] = el('b', {}, '–'), el('small', {}, unit))
    const warn = note(''), read = el('p', { class: 'lab-read' }), tone = el('p', { class: 'lab-read' }), clip = note(''); let heat = [], heatFor = ''   // quiet = background, loud = accent, loudest = text
    const heatMap = () => { const [a, b, c] = ['main', 'button', 'text'].map(n => css('--spice-' + n)), k = a + b + c; if (k === heatFor) return; heatFor = k; const px = [a, b, c].map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))), m = (p, q, u) => p.map((v, j) => v + (q[j] - v) * u); heat = [...Array(256)].map((_, i) => { const t = i / 255; return t < .75 ? m(px[0], px[1], (t / .75) ** 1.3) : m(px[1], px[2], (t - .75) / .25 * .8) }); gram.width = 0 }
    let seen = null, stamp = 0, curves = null, peaks = null, frozen = null, kept = null, hover = null, zoom = .1
    const ask = () => L.analyze({ scope: true, sides: o.view === 'sides', fft: o.fft, window: o.window, smooth: o.smooth, average: o.average, fall: o.fall }), change = p => { Object.assign(o, p); L.store.set('sound', o); if ('view' in p || 'fft' in p || 'window' in p || 'smooth' in p) { peaks = null; kept = null; frozen = null; buttons() } ask() }
    ask(); undo.push(() => L.analyze(null))

    // A graph over time. rows: [index into labHist entries, filled?]; guide: a dashed line at one value; ticks: moments to mark
    function trace(c, lo, hi, step, rows, guide, unit, ticks = []) {
      const [g, W, H] = fit(c), hot = css('--spice-button'), dim = css('--spice-highlight-elevated'), sub = css('--spice-subtext'), y = v => H - 14 - Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * (H - 20), now = performance.now(), length = o.span * 6e4, x = t => W - (now - t) / length * W; g.clearRect(0, 0, W, H); g.font = '12px system-ui, sans-serif'
      for (let v = lo + step; v < hi; v += step) { g.fillStyle = dim; g.fillRect(0, y(v), W, 1); g.fillStyle = sub; g.fillText(v === lo + step ? `${v} ${unit}` : v, 2, y(v) - 3) } g.fillStyle = sub; g.fillText(`${o.span} min ago`, 2, H - 2); g.textAlign = 'right'; g.fillText('now', W, H - 2); g.textAlign = 'left'
      if (guide != null) { g.strokeStyle = sub; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, y(guide)); g.lineTo(W, y(guide)); g.stroke(); g.setLineDash([]) }
      const from = labHist.findIndex(p => now - p[0] <= length + 500), every = Math.max(1, Math.floor((labHist.length - from) / (W * 2)))
      if (from >= 0) for (const [k, fill] of rows) { let open = false, x0 = 0, xl = 0; g.beginPath(); const end = () => { if (!open) return; if (fill) { g.lineTo(xl, H - 14); g.lineTo(x0, H - 14); g.closePath(); g.globalAlpha = .28; g.fillStyle = hot; g.fill(); g.globalAlpha = 1 } else { g.strokeStyle = hot; g.lineWidth = 1.5; g.stroke() } g.beginPath(); open = false }; let lt = 0; for (let i = from; i < labHist.length; i += every) { const p = labHist[i], v = p[k]; if (v == null || !Number.isFinite(v) || p[0] - lt > 1500 * every) end(); lt = p[0]; if (v == null || !Number.isFinite(v)) continue; xl = x(p[0]); if (!open) { open = true; x0 = xl; g.moveTo(xl, y(v)) } else g.lineTo(xl, y(v)) } end() }
      g.fillStyle = css('--spice-warn') || '#ff5a47'; for (const t of ticks) { const p = x(performance.now() - (Date.now() - t)); if (p >= 0) g.fillRect(p - 1, 0, 2, 7) }
    }
    const traces = () => { trace(loud, -48, 0, 12, [[1, true], [2, false]], L.data?.i, 'LUFS', L.data?.a?.clipList?.map(e => e[0])); trace(dyn, 0, 24, 6, [[3, false]], 10, 'dB') }

    // ---- the spectrum
    const Y = (v, H) => H - 18 - Math.max(0, Math.min(1, (v + 90) / 90)) * (H - 22)
    function line(g, v, W, H, fill) { const n = v.length - 1; g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo(i / n * W, Y(v[i], H)); if (fill) { g.lineTo(W, H - 18); g.lineTo(0, H - 18); g.closePath(); g.fill() } else g.stroke() }
    function drawSpectrum() {
      const [g, W, H] = fit(spec), hot = css('--spice-button'), dim = css('--spice-highlight-elevated'), sub = css('--spice-subtext'), ink = css('--spice-text'); g.clearRect(0, 0, W, H); g.font = '12px system-ui, sans-serif'; if (!W) return
      for (const v of [-20, -40, -60, -80]) { g.fillStyle = dim; g.fillRect(0, Y(v, H), W, 1); g.fillStyle = sub; g.fillText(v === -20 ? '-20 dBFS' : v, 2, Y(v, H) - 3) }
      for (const [h, t] of HERTZ) { g.fillStyle = dim; g.fillRect(fx(h) * W, 0, 1, H - 16); g.fillStyle = sub; g.fillText(t, fx(h) * W - 6, H - 4) }
      if (!curves) return
      const c = curves; g.fillStyle = hot; g.strokeStyle = hot; g.lineWidth = 1.5; g.globalAlpha = .4; line(g, c.main, W, H, true); g.globalAlpha = 1; line(g, c.main, W, H)
      if (c.side) { g.strokeStyle = ink; line(g, c.side, W, H) }
      if (peaks) { g.strokeStyle = sub; g.lineWidth = 1; line(g, peaks.v, W, H) }
      if (kept) { g.strokeStyle = ink; g.lineWidth = 1; g.setLineDash([5, 3]); line(g, kept, W, H); g.setLineDash([]) }
      if (hover != null) { g.fillStyle = ink; g.fillRect(hover * W, 0, 1, H - 18) }
    }
    /** What is under the pointer, or the clearest tones when it is elsewhere. */
    function readout() {
      const c = curves, tones = L.data?.a?.tones ?? [], dbfs = v => `${v.toFixed(1)} dBFS`, named = f => { const n = X.noteOf(f); return `${X.hertz(f)} (${n.name}${Math.abs(n.cents) >= 5 ? ` ${sgn(n.cents, 0)} cents` : ''})` }
      if (!c) return setText(read, '')
      if (hover == null) return setText(read, tones.length ? 'Strongest: ' + tones.slice(0, 3).map(([f, v]) => `${named(f)} ${dbfs(v)}`).join(' · ') : 'Point at the graph to read a frequency.')
      const i = Math.round(hover * (c.main.length - 1)), f = xf(hover), t = tones.find(t => Math.abs(Math.log2(t[0] / f)) < 1 / 24); setText(read, [t ? `Tone at ${named(t[0])}` : named(f), `${c.side ? 'mid ' : ''}${dbfs(c.main[i])}`, c.side && `side ${dbfs(c.side[i])}`, peaks && `peak ${dbfs(peaks.v[i])}`, kept && `reference ${dbfs(kept[i])} (${sgn(c.main[i] - kept[i])} dB)`].filter(Boolean).join(' · '))
    }
    spec.onpointermove = e => { const r = spec.getBoundingClientRect(); hover = Math.max(0, Math.min(1, (e.clientX - r.x) / r.width)); drawSpectrum(); readout() }; spec.onpointerleave = () => { hover = null; drawSpectrum(); readout() }

    /** One more moment of sound: a new column on the right (spectrogram) or a new row at the top (waterfall, same left to right as the spectrum). */
    /** A canvas forgets its picture when its size changes. This hands back a copy if that is about to happen. */
    const resized = c => { const d = devicePixelRatio || 1, w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (!c.width || !c.height || !w || !h || (w === c.width && h === c.height)) return null; const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); return o }
    function drawTime(v) {
      heatMap(); const was = resized(gram), [q, , , r] = fit(gram); if (was) { q.setTransform(1, 0, 0, 1, 0, 0); q.drawImage(was, 0, 0, gram.width, gram.height) } const px = Math.max(1, Math.round(2 * r)), across = o.time === 'fall', W = gram.width, H = gram.height, n = across ? W : H; if (!W || !H) return
      q.setTransform(1, 0, 0, 1, 0, 0); q.drawImage(gram, across ? 0 : -px, across ? px : 0); const im = q.createImageData(across ? W : px, across ? px : H)
      for (let k = 0; k < n; k++) { const b = (v.length - 1) * (across ? k / n : 1 - k / n), i = Math.floor(b), c = heat[Math.max(0, Math.min(255, Math.round((v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (b - i) + 85) / 75 * 255)))]; for (let j = 0; j < px; j++) { const p = (across ? j * W + k : k * px + j) * 4; im.data[p] = c[0]; im.data[p + 1] = c[1]; im.data[p + 2] = c[2]; im.data[p + 3] = 255 } }
      q.putImageData(im, across ? 0 : W - px, 0)
    }

    // ---- stereo
    function drawScope(p) {
      const [g, W, H] = fit(scope), cx = W / 2, R = Math.min(W / 2, H) - 4, sub = css('--spice-subtext'); if (!W) return; g.globalAlpha = .3; g.fillStyle = css('--spice-card'); g.fillRect(0, 0, W, H); g.globalAlpha = 1
      let e = 0; for (const v of p) e += v * v; zoom += (Math.max(.02, Math.sqrt(e / Math.max(1, p.length)) / 999 * 2.6) - zoom) * .08; g.fillStyle = css('--spice-button'); g.globalAlpha = .7
      // Rotated by 45 degrees: the same sound in both ears stands upright, opposite sounds lie flat. Folded upward, so nothing is hidden.
      for (let i = 0; i < p.length; i += 2) { const l = p[i] / 999 / zoom, r = p[i + 1] / 999 / zoom, s = l + r < 0 ? -1 : 1; g.fillRect(cx + s * (r - l) / 2 * R, H - 2 - s * (l + r) / 2 * R, 1.5, 1.5) }
      g.globalAlpha = 1; g.strokeStyle = css('--spice-highlight-elevated'); g.beginPath(); g.moveTo(cx, H - 2); g.lineTo(cx, 4); g.moveTo(cx, H - 2); g.lineTo(cx - R * .7, H - 2 - R * .7); g.moveTo(cx, H - 2); g.lineTo(cx + R * .7, H - 2 - R * .7); g.stroke(); g.fillStyle = sub; g.font = '12px system-ui, sans-serif'; g.fillText('L', Math.max(2, cx - R * .7 - 10), H - R * .7); g.fillText('R', cx + R * .7 + 4, H - R * .7)
    }
    const meters = {}, meter = (id, name, why, mid) => { const fill = el('b'), tick = el('u'), out = el('small', {}, '–'); meters[id] = { fill, tick, out }; return el('div', { class: `lab-meter${mid ? ' is-mid' : ''}`, title: why }, el('span', {}, name), el('i', {}, fill, tick), out) }
    const place = (id, a, b, tick, t) => { const m = meters[id]; m.fill.style.cssText = `left:${a * 100}%;width:${Math.max(0, b - a) * 100}%`; m.tick.style.cssText = tick == null ? 'display:none' : `left:${tick * 100}%`; setText(m.out, t) }
    const holds = [-120, -120]
    function stereo(a) {
      const u = v => Math.max(0, Math.min(1, (v + 60) / 60)), c = a.corr, num = v => v == null || v <= -100 ? '–' : v.toFixed(1)
      place('corr', c == null ? .5 : Math.min(.5, (c + 1) / 2), c == null ? .5 : Math.max(.5, (c + 1) / 2), null, c == null ? '–' : sgn(c, 2)); meters.corr.out.classList.toggle('is-hot', c < 0); place('width', 0, a.width ?? 0, null, a.width == null ? '–' : `${Math.round(a.width * 100)}%`)
      for (const [i, id] of [[0, 'l'], [1, 'r']]) { holds[i] = Math.max(a.pk[i] ?? -120, holds[i] - .8); place(id, 0, u(a.rms[i] ?? -120), u(holds[i]), `${num(a.rms[i])} / ${num(holds[i])}`) }
      setText(balance, a.bal == null ? '' : Math.abs(a.bal) < .3 ? 'Left and right are even.' : `${a.bal > 0 ? 'Right' : 'Left'} is ${Math.abs(a.bal).toFixed(1)} dB louder.`)
    }
    const balance = note('')

    // ---- controls
    const tools = el('div', { class: 'lab-row lab-tools' }), acts = el('div', { class: 'lab-row lab-acts' }), kHz = n => L.data?.fs ? ` (${(L.data.fs / n).toFixed(1)} Hz apart)` : ''
    const drawTools = () => { tools.hidden = !o.tools; tools.replaceChildren(
      pick('Detail', o.fft, [1024, 2048, 4096, 8192, 16384, 32768].map(n => [n, n.toLocaleString() + kHz(n)]), v => change({ fft: v })), pick('Window', o.window, [['hann', 'Hann'], ['hamming', 'Hamming'], ['blackman', 'Blackman'], ['blackman-harris', 'Blackman-Harris'], ['flattop', 'Flat top (exact levels)'], ['rectangular', 'None']], v => change({ window: v })),
      pick('Smoothing', o.smooth, [[0, 'None'], [12, '1/12 octave'], [6, '1/6 octave'], [3, '1/3 octave']], v => change({ smooth: v })), pick('Averaging', o.average, [[0, 'None'], [125, 'Fast (0.1 s)'], [1000, 'Slow (1 s)'], [3000, '3 s']], v => change({ average: v })),
      pick('Falls', o.fall, [[0, 'At once'], [60, '60 dB/s'], [20, '20 dB/s'], [10, '10 dB/s']], v => change({ fall: v })), pick('Peaks stay', o.hold, [[-1, 'Off'], [1000, '1 s'], [3000, '3 s'], [1e9, 'Until cleared']], v => { peaks = null; change({ hold: v }) })) }
    function buttons() { acts.replaceChildren(...[choice('Spectrum shows', o.view, [['both', 'Left + right'], ['sides', 'Mid and side']], v => change({ view: v })), btn(frozen ? 'Resume' : 'Freeze', () => { frozen = frozen ? null : L.data; buttons() }), btn(kept ? 'Clear reference' : 'Compare with now', () => { kept = kept ? null : curves && Float32Array.from(curves.main); buttons(); drawSpectrum() }, { title: 'Keeps this moment as a dashed line to compare with' }), o.hold > 1e8 && btn('Clear peaks', () => { peaks = null }), btn(o.tools ? 'Hide settings' : 'Settings', () => { change({ tools: !o.tools }); buttons(); drawTools() })].filter(Boolean)) }
    buttons(); drawTools()

    const ro = new ResizeObserver(() => { seen = null; still = false; traces(); drawSpectrum(); live() }); requestAnimationFrame(() => { for (const c of [spec, gram, loud, dyn, scope]) ro.observe(c) }); undo.push(() => ro.disconnect())
    const cards = { stereo: area('stereo', card('Stereo', scope, meter('corr', 'Correlation', '+1: both ears get the same. 0: unrelated. Below 0: parts cancel out when played in mono.', true), meter('width', 'Width', '0% is mono, 50% is two unrelated channels, 100% is only the difference between them.'), meter('l', 'Left', 'Average level, and peak, in dBFS'), meter('r', 'Right', 'Average level, and peak, in dBFS'), balance)) }
    let still = false, turn = false
    live = () => {
      bar.update(); const d = L.data, a = d?.a, slow = performance.now() - stamp > 250; body.classList.toggle('is-old', !!d?.spec && !modern())
      if (slow) { stamp = performance.now(); if (d?.spec && d.flow) { labHist.push([stamp, d.m, d.s, d.crest]); while (labHist.length && stamp - labHist[0][0] > 601e3) labHist.shift() } if (d?.flow || !still) traces(); still = !d?.flow }
      if (!d?.spec || d === seen) return; seen = d
      if (d.flow && !frozen) {
        const t = v => Float32Array.from(v, x => x / 10); curves = a?.spec ? o.view === 'sides' && a.mid ? { main: t(a.mid), side: t(a.side) } : { main: t(a.spec) } : modern() ? curves : { main: Float32Array.from(d.spec) }
        if (curves) { if (o.hold >= 0) peaks = X.holdPeaks(peaks, curves.main, performance.now(), { hold: o.hold, fall: 20 }); else peaks = null; drawSpectrum(); drawTime(curves.main) }
      }
      if (a?.scope && d.flow && (turn = !turn)) drawScope(a.scope); if (a && slow) stereo(a); if (!slow) return
      for (const [k, v] of Object.entries(vals)) setText(v, d[k] == null ? '–' : d[k].toFixed(1)); vals.tp.classList.toggle('is-hot', d.tp > -1); readout()
      setText(tone, a ? [a.centroid != null && `Centre of the spectrum ${X.hertz(a.centroid)}`, a.rolloff != null && `85% lies below ${X.hertz(a.rolloff)}`, a.flux != null && `change ${Math.round(a.flux * 100)}%`].filter(Boolean).join(' · ') : '')
      const last = a?.clipList?.at(-1), cut = d.gain?.cut; setText(clip, a ? [d.clips ? `Went over full scale ${d.clips} ${d.clips === 1 ? 'time' : 'times'} in this track. Last: ${sgn(last?.[2] ?? 0, 2)} dBTP at ${Math.floor((last?.[1] ?? 0) / 60)}:${String(Math.floor((last?.[1] ?? 0) % 60)).padStart(2, '0')}, ${['', 'left', 'right', 'both sides'][last?.[3] ?? 0]}.` : 'Never over full scale in this track.', cut > 0 && `Your settings cut ${cut.toLocaleString()} samples at full scale. Lower the preamp on the Equalizer page.`].filter(Boolean).join(' ') : ''); clip.classList.toggle('is-hot', cut > 0)
      const f = S()?.path?.()?.volume; setText(warn, [f != null && f < .995 && 'Spotify’s volume is below 100%, so loudness reads low.', S()?.path?.()?.stages?.norm && 'Volume normalization is on, so this isn’t the original loudness.'].filter(Boolean).join(' '))
    }
    const time = card('', el('div', { class: 'lab-row lab-acts' }, choice('Sound over time', o.time, [['gram', 'Spectrogram'], ['fall', 'Waterfall']], v => { gram.width = 0; change({ time: v }) })), gram, tone); time.querySelector('h2').remove(); gram.title = 'Stronger color is louder. Spectrogram: low notes at the bottom. Waterfall: low notes on the left, newest at the top.'
    return [bar, area('spec', card('Spectrum', acts, tools, spec, read)), area('gram', time), cards.stereo,
      area('loud', card('Loudness', el('div', { class: 'lab-tiles' }, tile('m', 'Momentary', 'LUFS', 'Last 0.4 seconds'), tile('s', 'Short-term', 'LUFS', 'Last 3 seconds'), tile('i', 'This track', 'LUFS', 'Everything heard since the track started, quiet parts gated out'), tile('tp', 'True peak', 'dBTP', 'Highest level, including between samples. Above −1 can distort on some gear.')), loud, note('Filled: right now. Line: last 3 seconds. Dashed: this track so far. Red marks: over full scale.'), warn, el('div', { class: 'lab-row' }, choice('Graph length', o.span, [[2, '2 min'], [10, '10 min']], v => { change({ span: v }); traces() }), btn('Measure again', () => L.reset())))),
      area('dyn', card('Dynamics', el('div', { class: 'lab-tiles' }, tile('crest', 'Crest factor', 'dB', 'Peak against average over 3 seconds. Heavily limited music is under about 10.'), tile('plr', 'Peak to loudness', 'LU', 'True peak minus the track’s loudness'), tile('lra', 'Loudness range', 'LU', 'How much the loudness moves between quiet and loud parts. Needs about 8 seconds of music.')), dyn, note('Crest factor over time. Below the dashed line usually means heavy limiting.'), clip))]
  }

  // ---------- EQ, headphones, pitch and devices
  const total = f => X.bandsAt(L.audio.bands, f, L.data?.fs)
  const B = (type, freq, gain, q = type === 'peak' ? 1 : .71) => ({ type, freq, gain, q, on: true })
  const PRESETS = { Flat: [], 'Bass lift': [B('lowshelf', 90, 5)], 'Clear vocals': [B('peak', 250, -2, .9), B('peak', 3000, 3, .9)], 'Soft treble': [B('peak', 6500, -3, 1.4), B('highshelf', 10000, -2)], 'Late night': [B('lowshelf', 80, -5), B('peak', 2500, 1.5, .8)] }
  const WAYS = { 'built-in': 'built in', bluetooth: 'Bluetooth', usb: 'USB', hdmi: 'HDMI', displayport: 'DisplayPort', airplay: 'AirPlay', thunderbolt: 'Thunderbolt', aggregate: 'combined device', virtual: 'virtual device' }
  function eq() {
    const bar = helperBar(), c = canvas(200, 'Equalizer curve. Use the band rows below to edit it with the keyboard.'), rows = el('div', { class: 'lab-bands' }), A = L.audio, rate_ = () => L.data?.fs
    const change = (p, redraw = true) => { L.set({ preset: null, ...p }); if (redraw) table(); sync(); paint() }
    const edit = (i, p, redraw) => change({ bands: A.bands.map((b, k) => k === i ? { ...b, ...p } : b) }, redraw), Y = (g, H) => H / 2 - g / 18 * (H / 2 - 10)
    function paint() {
      const [g, W, H] = fit(c), hot = css('--spice-button'), dim = css('--spice-highlight-elevated'), sub = css('--spice-subtext'); g.clearRect(0, 0, W, H); g.font = '12px system-ui, sans-serif'
      if (L.data?.spec && L.data.flow) { const bw = W / 96; g.globalAlpha = .16; g.fillStyle = hot; for (let i = 0; i < 96; i++) { const t = Math.max(0, Math.min(1, (L.data.spec[i] + 90) / 90)) * H; g.fillRect(i * bw, H - t, bw - 1, t) } g.globalAlpha = 1 }
      for (const v of [-12, -6, 0, 6, 12]) { g.fillStyle = v ? dim : sub; g.fillRect(0, Y(v, H), W, 1); g.fillStyle = sub; g.fillText(v === 12 ? '+12 dB' : sgn(v, 0), 2, Y(v, H) - 3) } for (const [f, t] of HERTZ) { g.fillStyle = dim; g.fillRect(fx(f) * W, 0, 1, H); g.fillStyle = sub; g.fillText(t, fx(f) * W + 3, H - 4) }
      const curve = lift => { g.beginPath(); for (let x = 0; x <= W; x += 2) g.lineTo(x, Y(total(xf(x / W)) + lift, H)) }
      if (A.preamp) { curve(A.preamp); g.strokeStyle = sub; g.lineWidth = 1; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]) }   // what really comes out, preamp included
      curve(0); g.strokeStyle = A.enabled && !A.bypass ? hot : sub; g.lineWidth = 2; g.stroke()
      A.bands.forEach((b, i) => { g.beginPath(); g.arc(fx(b.freq) * W, Y(b.gain, H), 8, 0, 7); g.fillStyle = b.on ? hot : dim; g.fill(); g.fillStyle = css('--spice-main'); g.font = '700 12px sans-serif'; g.textAlign = 'center'; g.fillText(i + 1, fx(b.freq) * W, Y(b.gain, H) + 3.5); g.textAlign = 'left' })
    }
    const at = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.x, e.clientY - r.y, r.width, r.height] }, near = (x, y, W, H) => A.bands.findIndex(b => Math.hypot(fx(b.freq) * W - x, Y(b.gain, H) - y) < 16)
    const spot = (x, y, W, H) => ({ freq: Math.round(Math.min(20000, Math.max(20, xf(x / W)))), gain: Math.round(Math.max(-18, Math.min(18, (H / 2 - y) / (H / 2 - 10) * 18)) * 2) / 2 })
    let drag = -1
    c.onpointerdown = e => { drag = near(...at(e)); if (drag >= 0) c.setPointerCapture(e.pointerId) }; c.onpointermove = e => { if (drag >= 0) edit(drag, spot(...at(e)), false) }; c.onpointerup = c.onpointercancel = () => { if (drag >= 0) { drag = -1; table() } }
    c.ondblclick = e => { const i = near(...at(e)); if (i >= 0) change({ bands: A.bands.filter((_, k) => k !== i) }); else if (A.bands.length < 12) change({ bands: [...A.bands, { ...B('peak', 1000, 0), ...spot(...at(e)) }] }) }
    c.addEventListener('wheel', e => { const i = near(...at(e)); if (i < 0) return; e.preventDefault(); edit(i, { q: Math.round(Math.min(12, Math.max(.1, A.bands[i].q * Math.exp(-e.deltaY / 300))) * 100) / 100 }) }, { passive: false })
    const num = (v, min, max, step, label, fn) => el('input', { type: 'number', value: v, min, max, step, 'aria-label': label, onkeydown: e => e.stopPropagation(), onchange: e => { const n = +e.target.value; if (Number.isFinite(n)) fn(Math.min(max, Math.max(min, n))) } })
    function table() { rows.replaceChildren(...A.bands.map((b, i) => { const sel = el('select', { 'aria-label': `Band ${i + 1} type`, onchange: e => edit(i, { type: e.target.value }) }, [['peak', 'Peak'], ['lowshelf', 'Low shelf'], ['highshelf', 'High shelf']].map(([v, t]) => el('option', { value: v, selected: b.type === v }, t))); return el('div', { class: 'lab-band' }, toggle(`${i + 1}`, b.on, () => edit(i, { on: !b.on })), sel, num(b.freq, 20, 20000, 1, 'Frequency in hertz', v => edit(i, { freq: v })), el('span', {}, 'Hz'), num(b.gain, -18, 18, .5, 'Gain in decibels', v => edit(i, { gain: v })), el('span', {}, 'dB'), num(b.q, .1, 12, .1, 'Width (Q)', v => edit(i, { q: v })), el('span', {}, 'Q'), btn('Remove', () => change({ bands: A.bands.filter((_, k) => k !== i) }))) })) }

    // ---- level: preamp, automatic preamp, and what is held back after a switch
    const pre = slider('Preamp', -24, 6, .1, A.preamp, v => `${sgn(v)} dB`, v => { L.set({ preamp: v, auto: false, held: 0 }); sync(); paint() }), level = el('div', { class: 'lab-row' }), held = el('div', { class: 'lab-row' }), boost = note('')
    const main = el('div', { class: 'lab-row' }), cross = slider('Crossfeed', 0, 1, .05, A.crossfeed, v => v ? `${Math.round(v * 100)}%` : 'Off', v => { L.set({ crossfeed: v }); sync() })
    /** Brings every control in line with the settings, whoever changed them: this page, a preset or a new output device. */
    function sync() {
      const m = X.maxBoost(A, rate_()), g = L.data?.gain
      if (document.activeElement !== pre.input) pre.input.set(A.preamp); if (document.activeElement !== cross.input) cross.input.set(A.crossfeed)
      level.replaceChildren(toggle('Automatic preamp', A.auto, () => { L.set({ auto: !A.auto, held: 0 }); sync(); paint() })); level.title = 'Turns the sound down just enough that no boost can go over full scale'
      setText(boost, !A.crossfeed && !A.bands.some(b => b.on && b.gain) && A.preamp <= 0 ? '' : m.db > .05 ? `Up to ${sgn(m.db)} dB at ${X.hertz(m.hz)}. Loud music can distort; turn on the automatic preamp.` : `Nothing is raised above full scale (highest: ${sgn(m.db)} dB at ${X.hertz(m.hz)}).`); boost.classList.toggle('is-hot', m.db > .05)
      held.replaceChildren(...(A.held > 0 ? [el('span', {}, `Held ${A.held.toFixed(1)} dB down so the switch wasn’t louder.`), btn('Use full level', () => { L.set(X.release(A)); sync(); paint() })] : [])); held.hidden = !(A.held > 0)
      main.replaceChildren(toggle('On', A.enabled, () => { L.set({ enabled: !A.enabled, bypass: false }); sync(); paint() }), ...(A.enabled && modern() ? [compare(() => A.bypass, v => { L.set({ bypass: v }); sync(); paint() }), el('small', { class: 'lab-dim' }, A.bypass ? (g?.match > .1 ? `The original stays at its own level; your settings are ${g.match.toFixed(1)} dB louder.` : 'At the same loudness as your settings') : '')] : []))
      drawPresets(); drawDevices()
    }

    // ---- presets
    const mine = el('div', { class: 'lab-list lab-presets' }), box = el('div'), told = note(''); let naming = null, sure = null, last = ''
    const field = (value, label, fn) => { const i = el('input', { type: 'text', value, maxLength: 60, 'aria-label': label, placeholder: label, onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter') fn(i.value); if (e.key === 'Escape') { naming = null; last = ''; drawPresets() } } }); return i }
    const load = p => { L.set(X.loadPreset(A, p, rate_())); table(); sync(); paint() }
    function drawPresets() {
      const key = JSON.stringify([L.presets.map(p => p.name), A.preset, naming, sure]); if (key === last) return; last = key
      mine.replaceChildren(...L.presets.map((p, i) => el('div', { class: 'lab-item' }, naming === i ? field(p.name, 'New name', v => { const n = X.uniqueName(v, L.presets.filter((_, k) => k !== i).map(q => q.name)); naming = null; if (A.preset === p.name) L.set({ preset: n }); L.setPresets(L.presets.map((q, k) => k === i ? { ...q, name: n } : q)); drawPresets() }) : el('span', {}, el('b', {}, p.name), A.preset === p.name ? ' in use' : ''),
        btn('Use', () => load(p)), btn('Rename', () => { naming = naming === i ? null : i; drawPresets(); mine.querySelector('input')?.focus() }), btn(sure === i ? 'Really delete?' : 'Delete', () => { if (sure !== i) { sure = i; drawPresets(); setTimeout(() => { sure = null; if (!gone) drawPresets() }, 3000); return } sure = null; L.setPresets(L.presets.filter((_, k) => k !== i)); drawPresets() }))))
      if (!L.presets.length) mine.replaceChildren(note('Nothing saved yet.'))
    }
    const save = v => { if (!v.trim()) return setText(told, 'Give it a name first.'); const n = X.uniqueName(v, L.presets.map(p => p.name)); L.setPresets([...L.presets, { name: n, preamp: Math.min(0, A.preamp + (A.held ?? 0)), bands: A.bands.map(b => ({ ...b })) }]); L.set({ preset: n }); name.value = ''; setText(told, `Saved as “${n}”.`); sync() }, name = field('', 'Name for the current EQ', save)
    const bring = (t, n) => { try { const r = X.importPresets(t, L.presets.map(p => p.name), n); L.setPresets([...L.presets, ...r.presets]); box.replaceChildren(); setText(told, `Added ${r.presets.map(p => `“${p.name}”`).join(', ')}.${r.notes.length ? ' ' + r.notes.join('; ') + '.' : ''}`); drawPresets() } catch (e) { setText(told, e.message) } }
    function openImport() { if (box.firstChild) return box.replaceChildren(); const t = el('textarea', { rows: 5, 'aria-label': 'EQ text', placeholder: 'Paste a ParametricEQ.txt from AutoEq or Equalizer APO, or presets copied from here', onkeydown: e => e.stopPropagation() }), f = el('input', { type: 'file', accept: '.txt,.json', 'aria-label': 'EQ file', onchange: async () => { const x = f.files[0]; if (x) x.size > 2e5 ? setText(told, 'That file is too large to be an EQ file.') : bring(await x.text(), x.name.replace(/\.[^.]+$/, '').replace(/ ?ParametricEQ$/i, '').trim() || 'Imported') } }); box.replaceChildren(t, el('div', { class: 'lab-row' }, btn('Add', () => bring(t.value)), f)); t.focus() }

    // ---- headphones
    function phonesUi() {
      const out = el('div', { class: 'lab-list' }), q = el('input', { type: 'search', placeholder: 'Your headphones', 'aria-label': 'Search headphone corrections', onkeydown: e => { e.stopPropagation(); if (e.key === 'Enter') go1() } }), tell1 = note('Measured corrections from AutoEq, an open project. Searching reads its public list on GitHub.')
      const go1 = async () => { if (!q.value.trim()) return; tell1.textContent = 'Searching…'; try { const l = await L.headphones(q.value); tell1.textContent = l.length ? 'Several entries are different measurements of the same headphones. Try them and keep the one you like.' : 'Nothing by that name. Try only the model.'; out.replaceChildren(...l.map(x => el('div', { class: 'lab-item' }, el('span', {}, el('b', {}, x.name), ' ', x.by), btn('Use', async () => { try { bring(await L.headphoneEq(x), `${x.name} (${x.by})`); load(L.presets.at(-1)); L.set({ enabled: true }) } catch (e) { tell1.textContent = `That one couldn’t be loaded: ${e.message}` } })))) } catch (e) { tell1.textContent = `The list couldn’t be read: ${e.message}` } }
      return [el('div', { class: 'lab-row' }, q, btn('Search', go1)), out, tell1]
    }

    // ---- devices
    const devs = el('div'); let lastDevs = ''
    function drawDevices() {
      const d = L.dev, key = JSON.stringify([d, L.perDevice, L.notice, L.profiles, modern()]); if (key === lastDevs) return; lastDevs = key
      const about = p => { const a = p.audio, n = a.bands.filter(b => b.on && b.gain).length; return [a.preset ?? (n ? `${n} ${n === 1 ? 'band' : 'bands'}` : 'flat'), a.crossfeed ? `crossfeed ${Math.round(a.crossfeed * 100)}%` : ''].filter(Boolean).join(', ') }
      devs.replaceChildren(...(modern() ? [el('p', { class: 'lab-text' }, d ? el('b', {}, d.name) : 'No output device', d ? ` ${WAYS[d.transport] ? WAYS[d.transport] + ', ' : ''}${d.fs / 1000} kHz` : ''), toggle('Remember settings for each device', L.perDevice, () => { L.setPerDevice(!L.perDevice); drawDevices() }), note(L.notice),
        ...Object.entries(L.profiles).map(([uid, p]) => el('div', { class: 'lab-item' }, el('span', {}, el('b', {}, p.name), ' ', about(p)), uid === d?.uid ? el('small', {}, 'now') : btn('Forget', () => { L.forgetDevice(uid); drawDevices() })))] : [note(OLD_NOTE)]))
    }

    const F = () => L.studio, setF = p => L.setStudio({ on: true, ...p }), watch1 = [], see = f => { watch1.push(f); return f }, pct = v => Math.round(v * 100) + '%', db = v => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB', sw = (label, get, fn) => { const b = toggle(label, get(), fn); see(() => setMark(b, 'aria-checked', get())); return b }, sl = (label, key, min, max, step, fmt, zero) => { const e = slider(label, min, max, step, F()[key], fmt, v => setF({ [key]: v }), zero); see(() => { if (document.activeElement !== e.input) e.input.set(+F()[key]) }); return e }
    // graphic EQ
    const faders = X.THIRDS.map((t, i) => { const v = el('input', { type: 'range', min: -12, max: 12, step: .5, value: F().bands[i], 'aria-label': `${t} Hz`, title: t + ' Hz', oninput: () => { v.title = `${t} Hz ${db(+v.value)}`; setF({ graphic: true, bands: F().bands.map((x, k) => k === i ? +v.value : x) }) }, ondblclick: () => setF({ bands: F().bands.map((x, k) => k === i ? 0 : x) }) }); see(() => { if (document.activeElement !== v && +v.value !== F().bands[i]) v.value = F().bands[i] }); return el('label', {}, v, el('span', {}, t)) })
    const graphic = more('31 bands', el('div', { class: 'lab-row' }, sw('Use it', () => F().on && F().graphic, () => setF({ graphic: !(F().on && F().graphic) })), btn('Flat', () => setF({ bands: Array(31).fill(0) }))), el('div', { class: 'lab-faders' }, ...faders), note('Raising a band first turns everything down by as much, so nothing gets louder than before. Double-click a slider to reset it.')); 
    // room correction
    const chooser = el('input', { type: 'file', accept: '.wav,audio/*', hidden: true, onchange: async () => { const f = chooser.files[0]; chooser.value = ''; if (!f) return; try { const r = await L.setRoom(f); told2.textContent = r.cut ? 'Only the first 2 seconds of the file are used.' : '' } catch (e) { told2.textContent = e.message } } }), told2 = note(''), file = el('span'), roomCard = el('div', {}, el('h3', {}, 'From a file'), el('div', { class: 'lab-row' }, sw('Use it', () => F().room2 && !!L.room(), () => L.room() ? setF({ room2: !F().room2 }) : chooser.click()), btn('Choose a file', () => chooser.click()), btn('Remove', () => L.setRoom(null)), chooser), file, told2, sl('Blend', 'roomMix', 0, 1, .01, pct, 1), note('Takes any impulse response as a WAV file. At 100% the song only goes through it, for correction; lower it to use a hall or a spring as reverb. For correction, use a filter, for example one exported from Room EQ Wizard (Export > Filter impulse response). It is turned down so no tone gets louder.')); see(() => { const r = L.room(), t = r ? `${r.name}, ${r.seconds.toFixed(2)} s` : 'No file yet.'; setText(file, t) })
    table(); sync(); requestAnimationFrame(paint); let shown = null, state = ''
    live = frame => { if (!frame || due(250)) { bar.update(); watch1.forEach(f => f()) } const now = frame ? state : JSON.stringify([A, L.dev, L.helper, L.notice, L.data?.gain?.match, L.health?.pitch?.ready, L.health?.pitch?.missed]); if (now !== state && drag < 0) { const bands = state && JSON.parse(state)[0].bands; state = now; if (JSON.stringify(bands) !== JSON.stringify(A.bands) && !rows.contains(document.activeElement)) table(); sync() } if (L.data !== shown && drag < 0) { shown = L.data; paint() } }; const ro = new ResizeObserver(paint); ro.observe(c); undo.push(() => ro.disconnect())
    main.title = 'Sends Spotify’s sound through your EQ, crossfeed and pitch. When it’s off, the sound isn’t touched.'; bar.prepend(main); bar.append(held)
    const speakers = sw('Speakers in a room', () => L.master.on && L.master.binaural, () => L.setMaster({ on: true, binaural: !(L.master.on && L.master.binaural) })), ml = (label, key, min, max, step, fmt, zero) => { const e = slider(label, min, max, step, L.master[key], fmt, v => L.setMaster({ [key]: v }), zero), out = e.querySelector('b'); see(() => { if (document.activeElement !== e.input) e.input.set(+L.master[key]) }); return e }, shape = el('div', {}, ml('Angle', 'angle', 10, 80, 1, v => v + '°', 30), ml('Room', 'room', 0, 1, .01, pct, .25)); see(() => { shape.hidden = !(L.master.on && L.master.binaural) })
    return [bar,
      area('eq', card('Parametric EQ', el('div', { class: 'lab-row' }, Object.entries(PRESETS).map(([n, b]) => btn(n, () => load({ name: n, bands: b }))), btn('Add band', () => A.bands.length < 12 && change({ bands: [...A.bands, B('peak', 1000, 0)] }))), c, note('Drag a dot to move it, scroll on it to change its width, double-click to add or remove one.'), rows, pre, level, boost, graphic)),
      el('div', { class: 'lab-stack lab-side' }, card('On headphones', cross, speakers, shape, note('Crossfeed lets each ear hear a little of the other side. “Speakers in a room” goes further and adds the delay and shadow of a head. Use one or the other.')),
        card('Your presets', mine, el('div', { class: 'lab-row' }, name, btn('Save', () => save(name.value))), el('div', { class: 'lab-row' }, btn('Import', openImport), btn('Copy all', async () => { try { await P.ClipboardAPI.copy(X.exportPresets(L.presets)); setText(told, `Copied ${L.presets.length} ${L.presets.length === 1 ? 'preset' : 'presets'}. Paste them anywhere to keep them.`) } catch { setText(told, 'Spotify didn’t allow copying.') } })), box, told),
        card('Corrections', el('h3', {}, 'For your headphones'), ...phonesUi(), roomCard), card('Output device', devs))]
  }

  // A summary of the whole history. The engine makes it when asked and keeps the last twelve; LAB_FP is an older one made by hand, if there is one.
  function fingerprint() {
    const bars = rows => { const m = Math.max(...rows.map(r => r[1])); return el('div', { class: 'lab-bars lab-bars-wide' }, rows.map(([k, v]) => el('div', {}, el('span', { title: k }, k), el('i', {}, el('b', { style: `width:${Math.max(.5, v / m * 100)}%` })), el('small', {}, `${v}%`)))) }
    const table = t => el('div', { class: 'lab-scroll' }, el('table', { class: 'lab-table' }, el('thead', {}, el('tr', {}, t.cols.map(c => el('th', { class: /^(Genre|Led by)$/.test(c) ? '' : 'is-num' }, c)))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((v, i) => el('td', { class: /^(Genre|Led by)$/.test(t.cols[i]) ? '' : 'is-num' }, v)))))))
    const part = s => card(s.title, ...s.text.map(t => el('p', { class: 'lab-text' }, t)), ...(s.bars ? [bars(s.bars)] : []), ...(s.table ? [table(s.table)] : []), ...(s.items ? [el('ul', { class: 'lab-ul' }, s.items.map(([a, b]) => el('li', {}, el('b', {}, a), ' ', b)))] : []), ...(s.note ? [note(s.note)] : []))
    const G = () => window.__sig, say = el('span', { role: 'status' }), main = btn('Refresh', () => refresh()), pick = el('select', { 'aria-label': 'Fingerprint', onchange: () => draw(+pick.value) }), box = el('div', { class: 'lab-body-in' }); let all = LAB_FP ? [LAB_FP] : [], here = true, busy = false; undo.push(() => { here = false }); pick.hidden = true
    const day = f => f.made ? new Date(f.made).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'The first one', plus = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
    const changes = s => s.plays === 0 && !s.fresh.length && !s.known ? card('Since the last one', el('p', { class: 'lab-text' }, 'No new plays, so the numbers are the same.')) : card(`Since ${new Date(s.at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`, el('div', { class: 'lab-tiles' }, [['Plays', plus(s.plays)], ['Minutes', plus(s.minutes)], ['Entropy', plus(s.bits, 2)], ['Effective genres', plus(s.eff)], ['Concentration', plus(s.hhi, 1)], ['Genres you know', plus(s.known)]].map(([a, b]) => el('div', { class: 'lab-tile' }, el('span', {}, a), el('b', {}, b)))), ...(s.artists.length ? [el('p', { class: 'lab-text' }, `New among your top artists: ${s.artists.join(', ')}.`)] : []), ...(s.fresh.length ? [el('p', { class: 'lab-text' }, `Genres you now know: ${s.fresh.join(', ')}${s.more ? ` and ${s.more} more` : ''}.`)] : []))
    const draw = (i = all.length - 1) => {
      const f = all[i]; pick.hidden = all.length < 2; pick.replaceChildren(...all.map((x, k) => el('option', { value: k }, day(x))).reverse()); pick.value = i; if (!f) return box.replaceChildren(card('Your fingerprint', el('p', { class: 'lab-text' }, 'A written summary of your whole listening history: how varied it is, which genres and artists shape it, and what is unusual about it.'), note('It needs your listening history and a finished scan on the Genre map.')))
      if (!busy) setText(say, f.sub); box.replaceChildren(card('In numbers', el('div', { class: 'lab-tiles' }, f.tiles.map(([a, b, c]) => el('div', { class: 'lab-tile' }, el('span', {}, a), el('b', {}, b), el('small', {}, c))))), ...(f.since ? [changes(f.since)] : []), ...f.sections.map(part))
    }
    /** Newest plays first, then the numbers. Without a connection it still works with what is here, and says so. */
    async function refresh() {
      if (busy) return; busy = true; main.disabled = true; let late = ''; const tell = t => { if (here) setText(say, t) }
      try {
        if (!G()) throw Error('Signal is still starting. Try again in a moment.'); tell('Getting your newest plays…'); await G().prepare()
        try { if ((await G().call('status')).statsfm) { await G().topUp(true); const newest = async t => { const j = (await G().call('jobs')).find(x => x.type === t); return j && G().call('wait', { id: j.id }) }; if ((await newest('history'))?.state !== 'done') throw Error(); await G().call('details').catch(() => {}); await newest('details') } } catch { late = ' stats.fm couldn’t be reached, so the newest plays may be missing.' }
        tell('Working out your fingerprint…'); const f = await G().call('makeFingerprint'); busy = false; if (!here) return; all = [...(LAB_FP ? [LAB_FP] : []), ...all.filter(x => x !== LAB_FP).slice(-11), f]; draw(); if (late) tell(f.sub + late)
      } catch (e) { tell(e?.message || 'That didn’t work. Try again.') } finally { busy = false; main.disabled = false; setText(main, all.length ? 'Refresh' : 'Make my fingerprint') }
    }
    main.title = 'Gets your newest plays and works everything out again. Earlier ones are kept.'; if (!all.length) setText(main, 'Make my fingerprint'); draw()
    ;(async () => { try { const l = await G()?.call('fingerprints'); if (here && !busy && l?.length) { all = [...(LAB_FP ? [LAB_FP] : []), ...l]; setText(main, 'Refresh'); draw() } } catch { /* what is shown stays */ } })()
    return [el('div', { class: 'lab-helper' }, main, pick, say), box]
  }

  // ---------- signal path: every step from the file to your ears, how untouched it is, and whether each part works
  function path() {
    const M = () => L.master, live1 = [], see = f => { live1.push(f); return f }, ms = v => v < 10 ? v.toFixed(1) + ' ms' : Math.round(v) + ' ms', db = v => `${sgn(v)} dB`, sw = (label, get, fn) => { const b = toggle(label, get(), fn); see(() => setMark(b, 'aria-checked', get())); return b }
    const flow = el('div', { class: 'lab-chain' }); let was = ''; see(() => { const c = L.chain(), k = JSON.stringify(c.map(s => [s.does, s.on, s.warn, s.ms == null ? '' : s.ms.toFixed(s.ms < 10 ? 1 : 0)])); if (k === was) return; was = k; flow.replaceChildren(...c.map(s => el('div', { class: `${s.on ? 'is-on' : ''} ${s.warn ? 'is-warn' : ''}` }, el('b', {}, s.name), el('span', {}, s.does), el('small', {}, s.ms ? ms(s.ms) : s.ms === 0 && s.on ? 'no delay' : '')))) })
    const total = note(''), work = note(''); see(() => { const l = L.data?.late; setText(total, l ? `Delay from Spotify to the output: ${ms(l.buffer + l.device + l.studio + l.master + l.slow)}. The output’s share is what macOS reports; Bluetooth adds more that can’t be seen here.` : 'Play something to see the delay of each step.'); setText(work, X.workload(l)) })
    const pacing = el('select', { 'aria-label': 'Delay', onchange: e => L.setPortion(e.target.value) }, ...[['auto', 'Delay: automatic'], ['short', 'Delay: shortest'], ['steady', 'Delay: steadiest']].map(([v, t]) => el('option', { value: v }, t))); pacing.value = L.portion
    const chainCard = card('Signal chain', flow, total, el('div', { class: 'lab-row' }, pacing, el('small', { class: 'lab-dim' }, 'Automatic answers your hands at once while you mix, and saves power while you only listen.')), work); chainCard.classList.add('is-wide')
    const bits = el('p', { class: 'lab-big' }), why = note(''), rateNote = note(''), exact = card('Untouched playback', bits, why, sw('Match the output to the music’s sample rate', () => L.match, () => L.setMatch(!L.match)), rateNote)
    see(() => { const d = L.data, e = d?.flow ? d.exact : null, st = S()?.settings?.() ?? {}; setText(bits, e === '16' || e === '24' ? `Spotify’s output is bit-exact (${e}-bit)` : e === 'changed' ? 'Spotify’s output isn’t bit-exact' : 'Play something to check'); const r = e === 'changed' ? X.whyChanged({ ...st, fs: L.dev?.fs }) : []; setText(why, e === 'changed' ? (r.length ? `Because ${r.join(', and ')}.` : 'Something in Spotify changes the sound; I can’t see what.') : e ? (d.on ? 'After that, Signal changes it on purpose, so what you hear isn’t bit-exact.' : 'This is as far as it can be checked: what the device does after macOS stays unknown.') : 'Looks at whether every sample sits exactly on a 16- or 24-bit step.'); setText(rateNote, !L.match ? 'Changes your Mac’s output rate while Spotify plays and puts it back when it stops. Other sounds may drop out for a moment.' : { matched: `The output runs at ${(L.dev?.fs ?? 44100) / 1000} kHz.`, none: 'This output doesn’t offer the music’s rate, so it’s left alone.', refused: 'macOS didn’t allow changing this output.', yours: 'You chose another rate, so it’s left alone.' }[d?.match] ?? 'Changes when music plays.') })
    // measuring
    const run = btn('Measure', () => { if (!L.bench()) setText(result, 'Signal Audio isn’t running, or needs an update.') }), result = note('Sends silent test tones through a copy of your current settings.'), plot = el('div', { class: 'lab-scroll' }); let shown = null
    see(() => { run.disabled = L.testing; setText(run, L.testing ? 'Measuring…' : 'Measure'); const m = L.measured; if (!m || m === shown) return; shown = m; setText(result, `A click takes ${m.ms} ms to get through. Tones at −6 dBFS, ${m.fs / 1000} kHz.${m.stems ? ' Taking the song apart isn’t included.' : ''}`); const p = v => v < .001 ? '<0.001%' : v < 1 ? v.toFixed(3) + '%' : v.toFixed(1) + '%'; plot.replaceChildren(el('table', { class: 'lab-table' }, el('tr', {}, ...['Tone', 'Level', 'Distortion', 'Everything else'].map((t, i) => el('th', { class: i ? 'is-num' : '' }, t))), ...m.tones.map(t => el('tr', {}, el('td', {}, X.hertz(t.hz)), el('td', { class: 'is-num' }, db(t.gain)), el('td', { class: 'is-num' }, p(t.thd)), el('td', { class: 'is-num' }, p(t.noise)))))) })
    const bench = card('Distortion, response and delay', el('div', { class: 'lab-row' }, run), result, plot, note('Distortion counts harmonics 2 to 10. Everything else includes them, plus reverb tails and noise.'))
    const box = el('div', { class: 'lab-body-in' }), top = el('b'), told = el('small', { class: 'lab-dim' }); let seen1 = '', groups
    const WORD = { ok: 'Working', bad: 'Problem', idle: 'Not needed right now', unknown: 'Unknown' }
    see(() => {
      groups = X.audioStatus({ link: L.link, helper: L.helper, data: L.data, health: L.health, audio: L.audio, dev: L.dev }); const key = JSON.stringify(groups); if (key === seen1) return; seen1 = key
      const bad = groups.flatMap(g => g[1]).filter(r => r[2] === 'bad'); setText(top, bad.length ? `${bad.length} ${bad.length === 1 ? 'problem' : 'problems'}: ${bad.map(r => r[0]).join(', ')}` : L.link === 'on' ? L.health ? 'No problems found' : 'Asking Signal Audio…' : 'Signal Audio isn’t connected'); top.classList.toggle('is-hot', bad.length > 0)
      box.replaceChildren(...groups.map(([t, rows]) => card(t, el('dl', { class: 'lab-facts' }, rows.map(([n, v, s, help]) => el('div', { class: 'is-' + s, title: help }, el('dt', {}, el('i', { role: 'img', 'aria-label': WORD[s] }), n), el('dd', {}, v, el('small', {}, help))))))))
    })
    live = () => live1.forEach(f => f()); return [el('div', { class: 'lab-bar' }, top, btn('Copy report', async () => { try { await P.ClipboardAPI.copy(X.statusText(groups)); setText(told, 'Copied, without the name of your output device.') } catch { setText(told, 'Spotify didn’t allow copying.') } }), told), chainCard, el('div', { class: 'lab-threes is-two' }, el('div', { class: 'lab-stack' }, exact), el('div', { class: 'lab-stack' }, bench)), more('Every part of Signal Audio', box)]
  }

  // ---------- effects: speed and pitch, reverb, the parts of a song, tape, width
  function effects() {
    const S = () => L.studio, set = p => { L.setStudio({ on: true, ...p }) }, live1 = [], see = f => { live1.push(f); return f }, pct = v => Math.round(v * 100) + '%', old = () => L.helper && L.helper < 8
    const sl = (label, key, min, max, step, fmt, zero, idx) => { const get = () => idx == null ? S()[key] : S()[key][idx], e = slider(label, min, max, step, get(), fmt, v => { set({ [key]: idx == null ? v : S()[key].map((x, i) => i === idx ? v : x) }) }, zero); see(() => { if (document.activeElement !== e.input) e.input.set(+get()) }); return e }
    const sw = (label, get, fn) => { const b = toggle(label, get(), fn); see(() => setMark(b, 'aria-checked', get())); return b }
    const main = sw('On', () => S().on, () => L.setStudio({ on: !S().on })), ab = compare(() => S().bypass, v => set({ bypass: v })), say = el('p', { class: 'lab-note lab-status' }), bar = el('div', { class: 'lab-bar' }, main, ab, say)
    see(() => { ab.draw(); ab.hidden = !S().on; const c = L.craft, t = old() ? 'Needs a newer Signal Audio.' : L.link === 'off' && S().on ? 'Signal Audio isn’t running. Open it from your Applications folder.' : c.failed ? `macOS’s voice model isn’t available (${c.failed}, ${c.code}).` : S().on && c.lag > .1 ? `The sound is held back ${(c.lag * 1000).toFixed(0)} ms. Lyrics and the time follow it.` : ''; setText(say, t) })
    // speed and pitch. Songs are slowed by Signal Audio; Spotify itself changes the speed of podcasts and audiobooks
    const isTrack = () => /^spotify:(track|local)/.test(P.PlayerAPI._state?.item?.uri ?? 'spotify:track'), spoken = () => +P.PlayerAPI._state?.speed || 1, speedNow = () => isTrack() ? L.slow.rate : spoken(), A = L.audio, told1 = note('')
    const speed = slider('Speed', .5, 1, .01, speedNow(), v => v.toFixed(2) + '×', async v => { if (isTrack()) return L.setSlow(v); try { await P.PlayerAPI.setSpeed(v); L.resend() } catch { setText(told1, 'Spotify refused that speed.') } }, 1); let songs = null; see(() => { const t = isTrack(); if (t !== songs) { songs = t; speed.input.max = t ? 1 : 3 } if (document.activeElement !== speed.input) speed.input.set(speedNow()); setText(told1, t ? '' : 'For a podcast or audiobook, Spotify changes the speed itself.') })
    const pitch = slider('Pitch', -12, 12, .1, A.pitch, v => v ? `${sgn(v)} semitones` : 'Original', v => L.set({ pitch: v, ...(v ? { enabled: true } : {}) })), why1 = note(''); see(() => { if (document.activeElement !== pitch.input) pitch.input.set(A.pitch); const w = X.pitchProblem(L.health) ?? ''; setText(why1, w); why1.classList.toggle('is-hot', !!w) })
    const pace = card('Speed and pitch', speed, sw('Keep the pitch when slower', () => isTrack() ? L.slow.keep : L.keepPitch, () => isTrack() ? L.setSlowKeep(!L.slow.keep) : L.setKeepPitch(!L.keepPitch)), pitch, sw('Keep voices natural', () => !!A.formant, () => L.set({ formant: !A.formant })), told1, why1)
    const reverb = card('Slowed + reverb', el('div', { class: 'lab-row' }, ...Object.keys(X.MOODS).map(n => btn(n, () => L.mood(n))), btn('Clean', () => { L.setStudio({ ...X.STUDIO, graphic: S().graphic, bands: S().bands, room2: S().room2, roomMix: S().roomMix, on: S().graphic || S().room2 }); L.setSlow(1) })), sl('Reverb', 'reverb', 0, 1, .01, pct, 0), sl('Decay', 'decay', .2, 12, .1, v => v.toFixed(1) + ' s', 2.5), more('Shape the reverb', sl('Room size', 'room', 0, 1, .01, pct, .6), sl('Damping', 'damp', 0, 1, .01, pct, .4), sl('Pre-delay', 'pre', 0, 250, 1, v => v.toFixed(0) + ' ms', 20), sl('Reverse', 'reverse', 0, 1, .01, pct, 0), sl('Reverse length', 'reverseTime', .2, 1.5, .05, v => v.toFixed(2) + ' s', .8)))
    // stems
    const part = p => () => set({ stems: true, vocals: 1, drums: 1, bass: 1, other: 1, ...p }), stems = card('Vocals, drums, bass, instruments', sw('Take the song apart', () => S().stems, () => set({ stems: !S().stems })), el('div', { class: 'lab-row' }, btn('Karaoke', part({ vocals: 0 })), btn('Only vocals', part({ drums: 0, bass: 0, other: 0 })), btn('No drums', part({ drums: 0 })), btn('Only drums and bass', part({ vocals: 0, other: 0 })), btn('All', part({}))), ...[['Vocals', 'vocals'], ['Drums', 'drums'], ['Bass', 'bass'], ['Instruments', 'other']].map(([n, k]) => { const e = sl(n, k, 0, 1, .01, pct, 1); e.input.addEventListener('input', () => S().stems || set({ stems: true })); return e }), note('The voice is found by macOS’s own neural model, on this Mac. It is made for speech, so some singing styles leave traces. Drums, bass and instruments are split by their shape and leak into each other a little.'))
    const tape = card('Tape', sl('Saturation', 'tape', 0, 1, .01, pct, 0), sl('Wow', 'wow', 0, 1, .01, pct, 0), sl('Flutter', 'flutter', 0, 1, .01, pct, 0))
    const db = v => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB', stereo = card('Stereo', sl('Width', 'width', 0, 2, .01, pct, 1), el('h3', {}, 'Middle (voice, kick, bass)'), ...['Low', 'Mid', 'High'].map((n, i) => sl(n, 'mid', -12, 12, .5, db, 0, i)), el('h3', {}, 'Sides (room, wide guitars, effects)'), ...['Low', 'Mid', 'High'].map((n, i) => sl(n, 'side', -12, 12, .5, db, 0, i)))
    // remembering
    const mem = el('p', { class: 'lab-text' }), song = btn('Remember for this song', () => { L.remember('song'); live() }), artist = btn('For this artist', () => { L.remember('artist'); live() }), drop = btn('Forget', () => { L.forget(); live() }), keep = card('Remember this sound', mem, el('div', { class: 'lab-row' }, song, artist, drop), note('Speed and everything on this page come back by themselves when that song or artist plays, and your usual sound returns after it.')); see(() => { const r = L.recalled, t = r ? `Using what you kept for this ${r.by}.` : 'Nothing kept for this song or artist.'; setText(mem, t); drop.disabled = !r })
    const hold = btn('Hold this moment', () => L.setMaster({ on: true, freeze: L.master.freeze ? 0 : 1 })), freeze = card('Spectral freeze', el('div', { class: 'lab-row' }, hold), note('Keeps the sound of this instant going while the song runs on underneath.')); see(() => { setMark(hold, 'aria-pressed', L.master.freeze > 0); setText(hold, L.master.freeze > 0 ? 'Let go' : 'Hold this moment') })
    live = () => live1.forEach(f => f()); return [bar, threes([pace, reverb], [stems, freeze], [stereo, tape, keep])]
  }

  // ---------- dynamics: how loud and quiet parts relate
  function dynamics() {
    const M = () => L.master, set = p => L.setMaster({ on: true, ...p }), live1 = [], see = f => { live1.push(f); return f }, old = () => L.helper && L.helper < 10, db = v => `${sgn(v)} dB`, ms = v => v < 10 ? v.toFixed(1) + ' ms' : Math.round(v) + ' ms', pct = v => Math.round(v * 100) + '%'
    const sl = (label, get, put, min, max, step, fmt, zero) => { const e = slider(label, min, max, step, get(), fmt, put, zero), out = e.querySelector('b'); see(() => { if (document.activeElement !== e.input && +e.input.value !== get()) { e.input.value = get(); out.textContent = fmt(+get()) } }); return e }
    const sw = (label, get, fn) => { const b = toggle(label, get(), fn); see(() => setMark(b, 'aria-checked', get())); return b }
    const down = (label, get) => { const i = el('i'), v = el('b', {}, '0.0 dB'), e = el('div', { class: 'lab-down', title: 'How much it is turning the sound down right now' }, el('span', {}, label), el('div', {}, i), v); see(() => { const d = L.data?.flow && M().on ? get(L.data?.master) ?? 0 : 0; i.style.transform = `scaleX(${Math.min(1, Math.abs(d) / 18)})`; setText(v, db(d || 0)) }); return e }
    const say = el('p', { class: 'lab-note lab-status' }), ab = compare(() => M().bypass, v => set({ bypass: v }))
    const bar = el('div', { class: 'lab-bar' }, sw('On', () => M().on, () => L.setMaster({ on: !M().on })), ab, ...Object.keys(X.DYNAMICS).filter(n => !X.DYNAMICS[n].binaural).map(n => btn(n, () => L.dynamics(n))), btn('Reset', () => L.setMaster({ ...X.cleanMaster({}), on: M().on })), say)
    see(() => { ab.draw(); ab.hidden = !M().on; setText(say, old() ? 'Needs a newer Signal Audio.' : L.link === 'off' && M().on ? 'Signal Audio isn’t running. Open it from your Applications folder.' : L.data?.master?.cuts > 0 ? `${L.data.master.cuts} samples were cut at full scale. Turn the limiter on.` : '') })
    // compressor
    const curve = canvas(130, 'Compressor curve: level in against level out'), comp = (label, k, ...r) => sl(label, () => M().comp[k], v => { set({ comp: { on: true, [k]: v } }); paint() }, ...r)
    function paint() { const [g, W, H] = fit(curve), c = M().comp, x = v => (v + 60) / 60 * W, y = v => H - (v + 60) / 60 * H; if (!W) return; g.clearRect(0, 0, W, H); g.fillStyle = css('--spice-highlight-elevated'); for (const v of [-48, -36, -24, -12]) { g.fillRect(x(v), 0, 1, H); g.fillRect(0, y(v), W, 1) } g.strokeStyle = css('--spice-subtext'); g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, H); g.lineTo(W, 0); g.stroke(); g.setLineDash([]); g.strokeStyle = c.on && M().on ? css('--spice-button') : css('--spice-subtext'); g.lineWidth = 2; g.beginPath(); for (let v = -60; v <= 0; v++) g.lineTo(x(v), y(Math.min(0, X.squeeze(v, c) + c.makeup))); g.stroke(); g.lineWidth = 1; g.fillStyle = css('--spice-subtext'); g.font = '12px system-ui, sans-serif'; g.fillText('-24 dB', x(-24) + 3, H - 4) }
    let drawn = ''; see(() => { const k = JSON.stringify([M().comp, M().on, curve.clientWidth, css('--spice-button')]); if (k !== drawn) { drawn = k; paint() } })
    const compCard = card('Compressor', sw('Use it', () => M().comp.on, () => set({ comp: { on: !M().comp.on } })), curve, down('Now', d => d?.comp), comp('Threshold', 'threshold', -60, 0, .5, db, -18), comp('Ratio', 'ratio', 1, 20, .1, v => v.toFixed(1) + ':1', 2), comp('Attack', 'attack', .1, 200, .1, ms, 15), comp('Release', 'release', 10, 2000, 5, ms, 150), comp('Knee', 'knee', 0, 24, 1, db, 6), comp('Makeup', 'makeup', 0, 12, .5, db, 0), note('Makeup gain makes quiet parts louder. The limiter always comes with it, so nothing goes over full scale.'))
    // multiband
    const band = (i, k, v) => set({ multi: true, bands: M().bands.map((b, j) => j === i ? { ...b, [k]: v } : b) }), hz = v => X.hertz(v)
    const multi = card('Four bands', sw('Use it', () => M().multi, () => set({ multi: !M().multi })), el('div', { class: 'lab-quad' }, ...['Bass', 'Low mids', 'High mids', 'Treble'].map((n, i) => el('div', {}, el('h3', {}, n), down('Now', d => d?.bands?.[i]), sl('Threshold', () => M().bands[i].threshold, v => band(i, 'threshold', v), -60, 0, 1, db, -24), sl('Ratio', () => M().bands[i].ratio, v => band(i, 'ratio', v), 1, 10, .1, v => v.toFixed(1) + ':1', 2), sl('Level', () => M().bands[i].gain, v => band(i, 'gain', v), -12, 6, .5, db, 0)))), ...[['Bass up to', 0, 40, 400], ['Low mids to', 1, 450, 3000], ['High mids to', 2, 3500, 14000]].map(([n, i, a, b]) => sl(n, () => M().splits[i], v => set({ splits: M().splits.map((x, j) => j === i ? v : x) }), a, b, 10, hz, X.MASTER.splits[i]))); multi.classList.add('is-wide')
    // dynamic EQ
    const dyn = (i, p) => set({ dyn: M().dyn.map((d, j) => j === i ? { ...d, ...p } : d) }), dynCard = card('Dynamic EQ', note('Each band only acts while its range is loud.'), el('div', { class: 'lab-quad' }, ...M().dyn.map((_, i) => el('div', {}, sw(['Boom', 'Mud', 'Harshness', 'Hiss'][i], () => M().dyn[i].on, () => dyn(i, { on: !M().dyn[i].on })), down('Now', d => d?.dyn?.[i]), sl('Frequency', () => Math.log2(M().dyn[i].freq / 30), v => dyn(i, { freq: Math.round(30 * 2 ** v) }), 0, 9, .01, v => hz(30 * 2 ** v), Math.log2(X.MASTER.dyn[i].freq / 30)), sl('Width (Q)', () => M().dyn[i].q, v => dyn(i, { q: v }), .3, 8, .1, v => v.toFixed(1), 1.5), sl('Threshold', () => M().dyn[i].threshold, v => dyn(i, { threshold: v }), -70, 0, 1, db, -30), sl('Change', () => M().dyn[i].range, v => dyn(i, { range: v }), -18, 9, .5, db, -6))))); dynCard.classList.add('is-wide')
    const limit = card('Limiter', sw('Use it', () => M().limit.on, () => set({ limit: { on: !M().limit.on } })), down('Now', d => d?.limit), sl('Ceiling', () => M().limit.ceiling, v => set({ limit: { on: true, ceiling: v } }), -12, 0, .1, v => `${v.toFixed(1)} dBTP`, -1), sl('Release', () => M().limit.release, v => set({ limit: { release: v } }), 10, 2000, 5, ms, 120), note('Looks 4 ms ahead and watches the peaks between samples too.'))
    // channels
    const mono = el('p', { class: 'lab-text' }), chan = card('Channels', sl('Left delay', () => M().delayL, v => set({ delayL: v }), 0, 20, .05, v => `${v.toFixed(2)} ms`, 0), sl('Right delay', () => M().delayR, v => set({ delayR: v }), 0, 20, .05, v => `${v.toFixed(2)} ms`, 0), sl('Left level', () => M().trimL, v => set({ trimL: v }), -12, 0, .1, db, 0), sl('Right level', () => M().trimR, v => set({ trimR: v }), -12, 0, .1, db, 0), note('For a speaker that is closer than the other: 1 ms is 34 cm.'), sw('Listen in mono', () => M().mono, () => set({ mono: !M().mono })), mono)
    see(() => { const m = L.data?.mono; setText(mono, !m || !L.data.flow ? 'Play something to see what mono would lose.' : (l => l.length ? `In mono, this loses ${l.join(', ')}.` : `Mono compatible: almost nothing is lost (correlation ${m.alike.toFixed(2)}).`)(['bass', 'middle', 'treble'].map((n, i) => m.loss[i] < -1.5 ? `${Math.abs(m.loss[i]).toFixed(1)} dB of ${n}` : null).filter(Boolean))) })
    live = () => live1.forEach(f => f()); const two = threes([compCard], [limit, chan]); two.classList.add('is-two'); return [bar, two, multi, dynCard]
  }
  const PAGES = { live: ['Live', live0], eq: ['Equalizer', eq], effects: ['Effects', effects], dynamics: ['Dynamics', dynamics], path: ['Signal path', path], fingerprint: ['Fingerprint', fingerprint] }, OLD = { sound: 'live', studio: 'effects', master: 'dynamics', status: 'path' }
  /** How often each page needs a new reading, in seconds. */
  const PACE = { live: .04, eq: .05, dynamics: .08, effects: .5, path: .5 }
  const CLS = { live: 'lab-sound', effects: 'lab-flow', dynamics: 'lab-flow', path: 'lab-flow' }
  function go(p) {
    p = OLD[p] ?? p; if (!PAGES[p]) p = 'live'; labPage = p; undo.splice(0).forEach(f => f()); live = () => {}; body.className = `lab-body lab-${p} ${CLS[p] ?? ''}`; const l = PAGES[p][1](), bar = /lab-(helper|bar)/.test(l[0]?.className) ? l.shift() : null
    head.replaceChildren(el('h1', {}, PAGES[p][0]), ...(bar ? [bar] : [])); body.replaceChildren(...l); body.scrollTop = 0; L.every('lab', PACE[p]); L.show(true, !!PACE[p]); window.__space?.at('lab', p); live()
  }
  const jump = e => go(e.detail); window.addEventListener('signal:lab', jump); undo.last = () => window.removeEventListener('signal:lab', jump)
  const main = outer.closest('.Root__main-view') ?? outer.parentElement, size = () => { root.style.height = `calc(${main.clientHeight}px / var(--sig-text, 1))` }; let unnav = null; const front = () => { unnav ??= window.__space?.nav(outer, 'lab') }; front(); window.addEventListener('signal:space-ready', front); const ro = new ResizeObserver(size); ro.observe(main); size()
  for (const e of SHADES) window.addEventListener(e, forget)
  go(labAsked() ?? labPage); const off = L.on(frame => { if (!document.hidden) live(frame) }), slow = setInterval(() => { if (!document.hidden) live() }, 1000)
  return () => { gone = true; undo.last(); unnav?.(); if (home) outer.remove(); window.removeEventListener('signal:space-ready', front); for (const e of SHADES) window.removeEventListener(e, forget); off(); clearInterval(slow); ro.disconnect(); undo.forEach(f => f()); L.every('lab'); L.show(false) }
}
function LabApp() { const R = Spicetify.React, ref = R.useRef(null); R.useLayoutEffect(() => labMount(ref.current), []); return R.createElement('section', { className: 'sig-app', ref, 'aria-label': 'Lab' }) }
const render = () => Spicetify.React.createElement(LabApp)
