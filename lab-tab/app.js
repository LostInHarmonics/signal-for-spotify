// Lab: live sound, parametric EQ, keys, colours and listening history. The always-on half is signal-lab.js.
const LAB_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const labCamelot = (k, major) => ((major ? k : (k + 3) % 12) * 7 + 7) % 12 + 1
const labKey = (k, major) => `${LAB_NAMES[k]} ${major ? 'major' : 'minor'}`
const LAB_FP = null /*FINGERPRINT*/
let labPage = 'sound'
const labHist = [] // the last ten minutes of loudness, kept while you move between Lab pages
function labMount(root) {
  const P = Spicetify.Platform, L = window.__lab, S = () => window.__signal
  const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k === 'class' ? e.className = v : k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e ? e[k] = v : e.setAttribute(k, v); e.append(...kids.flat().filter(x => x != null && x !== false)); return e }
  const svg = (tag, props, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : e.setAttribute(k, v); e.append(...kids); return e }
  const btn = (text, fn, extra = {}) => el('button', { class: 'lab-btn', type: 'button', onclick: fn, ...extra }, text)
  // The graphs ask for colors on every frame. Asking the browser makes it recheck the whole page's styles, so answers are kept until the colors change.
  const shades = new Map(), forget = () => shades.clear(), css = n => { let v = shades.get(n); if (v === undefined) shades.set(n, v = getComputedStyle(document.documentElement).getPropertyValue(n).trim()); return v }, SHADES = ['signal:colors', 'signal:tint']
  const toggle = (label, on, fn) => el('button', { class: 'lab-sw', type: 'button', role: 'switch', 'aria-checked': String(on), onclick: fn }, el('i'), label)
  const card = (title, ...kids) => el('section', { class: 'lab-card' }, el('h2', {}, title), ...kids), area = (n, c) => { c.style.gridArea = n; return c }
  const note = t => el('p', { class: 'lab-note' }, t)
  const slider = (label, min, max, step, value, fmt, fn, zero = 0) => { const out = el('b', {}, fmt(value)), i = el('input', { type: 'range', min, max, step, value, 'aria-label': label, oninput: () => { out.textContent = fmt(+i.value); fn(+i.value) }, ondblclick: () => { i.value = zero; out.textContent = fmt(zero); fn(zero) } }); i.set = v => { i.value = v; out.textContent = fmt(v) }; const r = el('label', { class: 'lab-slide' }, el('span', {}, label), i, out); r.input = i; return r }
  const canvas = (h, label) => el('canvas', { class: 'lab-canvas', style: `min-height:${h}px`, role: 'img', 'aria-label': label })
  const fit = c => { const d = devicePixelRatio || 1, w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (w && (c.width !== w || c.height !== h)) { c.width = w; c.height = h } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); return [g, c.clientWidth, c.clientHeight, d] }
  if (!L) { root.replaceChildren(note('Lab is still starting. Open this tab again in a moment.')); return () => {} }
  const tabs = el('nav', { class: 'lab-tabs' }), body = el('div', { class: 'lab-body' }); root.replaceChildren(tabs, body)
  let live = () => {}, gone = false, undo = []
  const sgn = (v, d = 1) => (v > 0 ? '+' : '') + v.toFixed(d)
  const fx = f => Math.log(f / 20) / Math.log(1000), xf = x => 20 * 1000 ** x

  const X = L.logic, modern = () => L.helper >= 2, OLD_NOTE = 'Signal Audio is an older version, so only the basic graphs work. Run audio-helper/install.sh to update it.'
  function helperBar() {
    const text = el('span'), bar = el('div', { class: 'lab-helper' }, text)
    bar.update = () => { const d = L.data, ok = L.link === 'on' && d?.spec, old = ok && !modern() ? ` ${OLD_NOTE}` : ''; const msg = (ok ? (d.flow ? `${d.on ? 'Processing' : 'Listening'} at ${d.fs / 1000} kHz.` : `Ready. Play something to see it here.`) : L.link === 'on' ? d?.status ?? 'Starting' : 'Signal Audio isn’t running. Open it from the Applications folder in your home folder, and this page will connect by itself.') + old; if (text.textContent !== msg) text.textContent = msg }
    bar.update(); return bar
  }
  const setText = (e, t) => { if (e.textContent !== t) e.textContent = t }
  const pick = (label, value, options, fn) => el('label', { class: 'lab-pick' }, el('span', {}, label), el('select', { 'aria-label': label, onchange: e => fn(options[e.target.selectedIndex][0]) }, options.map(([v, t]) => el('option', { selected: v === value }, t))))
  const choice = (label, value, options, fn) => { const box = el('div', { class: 'lab-seg', role: 'group', 'aria-label': label }), draw = v => box.replaceChildren(...options.map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(k === v), onclick: () => { draw(k); fn(k) } }, t))); draw(value); return box }
  const HERTZ = [[50, '50'], [100, '100'], [500, '500'], [1000, '1k'], [5000, '5k'], [10000, '10k']]

  // ---------- Sound. Levels are dBFS (0 = the loudest digital level); between-sample peaks are dBTP; loudness is LUFS; differences in loudness are LU.
  const SOUND = { view: 'both', time: 'gram', fft: 8192, window: 'hann', smooth: 0, average: 0, fall: 0, hold: 1000, span: 2, tools: false }
  function sound() {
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
    function drawTime(v) {
      heatMap(); const [q, , , r] = fit(gram), px = Math.max(1, Math.round(2 * r)), across = o.time === 'fall', W = gram.width, H = gram.height, n = across ? W : H; if (!W || !H) return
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

    const ro = new ResizeObserver(() => { seen = null; traces(); drawSpectrum(); live() }); requestAnimationFrame(() => { for (const c of [spec, gram, loud, dyn, scope]) ro.observe(c) }); undo.push(() => ro.disconnect())
    const cards = { stereo: area('stereo', card('Stereo', scope, meter('corr', 'Correlation', '+1: both ears get the same. 0: unrelated. Below 0: parts cancel out when played in mono.', true), meter('width', 'Width', '0% is mono, 50% is two unrelated channels, 100% is only the difference between them.'), meter('l', 'Left', 'Average level, and peak, in dBFS'), meter('r', 'Right', 'Average level, and peak, in dBFS'), balance)) }
    live = () => {
      bar.update(); const d = L.data, a = d?.a, slow = performance.now() - stamp > 250; body.classList.toggle('is-old', !!d?.spec && !modern())
      if (slow) { stamp = performance.now(); if (d?.spec && d.flow) { labHist.push([stamp, d.m, d.s, d.crest]); while (labHist.length && stamp - labHist[0][0] > 601e3) labHist.shift() } traces() }
      if (!d?.spec || d === seen) return; seen = d
      if (d.flow && !frozen) {
        const t = v => Float32Array.from(v, x => x / 10); curves = a?.spec ? o.view === 'sides' && a.mid ? { main: t(a.mid), side: t(a.side) } : { main: t(a.spec) } : modern() ? curves : { main: Float32Array.from(d.spec) }
        if (curves) { if (o.hold >= 0) peaks = X.holdPeaks(peaks, curves.main, performance.now(), { hold: o.hold, fall: 20 }); else peaks = null; drawSpectrum(); drawTime(curves.main) }
      }
      if (a?.scope && d.flow) drawScope(a.scope); if (a && slow) stereo(a); if (!slow) return
      for (const [k, v] of Object.entries(vals)) setText(v, d[k] == null ? '–' : d[k].toFixed(1)); vals.tp.classList.toggle('is-hot', d.tp > -1); readout()
      setText(tone, a ? [a.centroid != null && `Centre of the spectrum ${X.hertz(a.centroid)}`, a.rolloff != null && `85% lies below ${X.hertz(a.rolloff)}`, a.flux != null && `change ${Math.round(a.flux * 100)}%`].filter(Boolean).join(' · ') : '')
      const last = a?.clipList?.at(-1), cut = d.gain?.cut; setText(clip, a ? [d.clips ? `Went over full scale ${d.clips} ${d.clips === 1 ? 'time' : 'times'} in this track. Last: ${sgn(last?.[2] ?? 0, 2)} dBTP at ${Math.floor((last?.[1] ?? 0) / 60)}:${String(Math.floor((last?.[1] ?? 0) % 60)).padStart(2, '0')}, ${['', 'left', 'right', 'both sides'][last?.[3] ?? 0]}.` : 'Never over full scale in this track.', cut > 0 && `Your settings cut ${cut.toLocaleString()} samples at full scale. Lower the preamp in EQ & pitch.`].filter(Boolean).join(' ') : ''); clip.classList.toggle('is-hot', cut > 0)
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
    const bar = helperBar(), c = canvas(200, 'Equalizer curve. Use the band rows below to edit it with the keyboard.'), rows = el('div', { class: 'lab-bands' }), A = L.audio, path = el('p', { class: 'lab-path' }), rate_ = () => L.data?.fs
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

    const pitchNote = note('')
    // ---- level: preamp, automatic preamp, and what is held back after a switch
    const pre = slider('Preamp', -24, 6, .1, A.preamp, v => `${sgn(v)} dB`, v => { L.set({ preamp: v, auto: false, held: 0 }); sync(); paint() }), level = el('div', { class: 'lab-row' }), held = el('div', { class: 'lab-row' }), boost = note('')
    const main = el('div', { class: 'lab-row' }), cross = slider('Crossfeed', 0, 1, .05, A.crossfeed, v => v ? `${Math.round(v * 100)}%` : 'Off', v => { L.set({ crossfeed: v }); sync() }), pitch = slider('Pitch', -12, 12, .1, A.pitch, v => v ? `${sgn(v)} semitones` : 'Original', v => { L.set({ pitch: v }); sync() })
    /** Brings every control in line with the settings, whoever changed them: this page, a preset or a new output device. */
    function sync() {
      const m = X.maxBoost(A, rate_()), g = L.data?.gain
      if (document.activeElement !== pre.input) pre.input.set(A.preamp); if (document.activeElement !== cross.input) cross.input.set(A.crossfeed); if (document.activeElement !== pitch.input) pitch.input.set(A.pitch)
      level.replaceChildren(toggle('Automatic preamp', A.auto, () => { L.set({ auto: !A.auto, held: 0 }); sync(); paint() })); level.title = 'Turns the sound down just enough that no boost can go over full scale'
      setText(boost, !A.crossfeed && !A.bands.some(b => b.on && b.gain) && A.preamp <= 0 ? '' : m.db > .05 ? `Up to ${sgn(m.db)} dB at ${X.hertz(m.hz)}. Loud music can distort; turn on the automatic preamp.` : `Nothing is raised above full scale (highest: ${sgn(m.db)} dB at ${X.hertz(m.hz)}).`); boost.classList.toggle('is-hot', m.db > .05)
      held.replaceChildren(...(A.held > 0 ? [el('span', {}, `Held ${A.held.toFixed(1)} dB down so the switch wasn’t louder.`), btn('Use full level', () => { L.set(X.release(A)); sync(); paint() })] : [])); held.hidden = !(A.held > 0)
      main.replaceChildren(toggle(A.enabled ? 'Processing is on' : 'Processing is off', A.enabled, () => { L.set({ enabled: !A.enabled, bypass: false }); sync(); paint() }),
        ...(A.enabled && modern() ? [choice('Compare', !!A.bypass, [[false, 'With EQ'], [true, 'Original']], v => { L.set({ bypass: v }); sync(); paint() }), el('small', { class: 'lab-dim' }, A.bypass ? (g?.match > .1 ? `The original stays at its own level; your settings are ${g.match.toFixed(1)} dB louder.` : 'Same loudness as your settings') : '')] : []))
      const src = document.querySelector('#sig-chip span')?.textContent; path.replaceChildren(...X.signalPath({ source: src && src !== '—' ? src : null, audio: A, dev: L.dev, on: A.enabled, pitchReady: L.health?.pitch?.ready !== false }).flatMap(([k, v], i) => [i ? el('i', { 'aria-hidden': 'true' }, '→') : null, el('span', {}, `${k} `, el('b', {}, v))]).filter(Boolean))
      const why = X.pitchProblem(L.health); setText(pitchNote, why ?? ''); pitchNote.classList.toggle('is-hot', !!why)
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

    const sp = P.PlayerAPI._state?.speed || 1, isTrack = () => /^spotify:(track|local)/.test(P.PlayerAPI._state?.item?.uri ?? 'spotify:track'), msg = note(''), rate = slider('Speed', .5, 3, .05, sp, v => v.toFixed(2) + '×', async v => { try { await P.PlayerAPI.setSpeed(v); L.resend() } catch { msg.textContent = 'Spotify refused that speed for what’s playing.'; rate.input.set(1) } }, 1)
    const keep = el('div'); let was = null
    const drawKeep = () => keep.replaceChildren(toggle('Keep pitch when speed changes', L.keepPitch, () => { L.setKeepPitch(!L.keepPitch); drawKeep() }))
    const kind = () => { const t = isTrack(); if (t !== was) { was = t; rate.input.disabled = t; msg.textContent = t ? 'This slider is for podcasts and audiobooks. To slow songs down, use the speed button beside the play controls.' : '' } }
    drawKeep(); table(); sync(); requestAnimationFrame(paint); let shown = null, state = ''
    live = () => { bar.update(); kind(); const now = JSON.stringify([A, L.dev, L.helper, L.notice, L.data?.gain?.match, L.health?.pitch?.ready, L.health?.pitch?.missed]); if (now !== state && drag < 0) { const bands = state && JSON.parse(state)[0].bands; state = now; if (JSON.stringify(bands) !== JSON.stringify(A.bands) && !rows.contains(document.activeElement)) table(); sync() } if (L.data !== shown && drag < 0) { shown = L.data; paint() } }; kind(); const ro = new ResizeObserver(paint); ro.observe(c); undo.push(() => ro.disconnect())
    main.title = 'When this is on, Spotify’s sound goes through your EQ, crossfeed and pitch before it reaches your headphones. When it’s off, Spotify’s sound isn’t touched.'; bar.prepend(main); bar.append(path, held)
    return [bar,
      area('eq', card('Parametric EQ', el('div', { class: 'lab-row' }, Object.entries(PRESETS).map(([n, b]) => btn(n, () => load({ name: n, bands: b }))), btn('Add band', () => A.bands.length < 12 && change({ bands: [...A.bands, B('peak', 1000, 0)] }))), c, note('Drag a dot to move it, scroll on it to change its width, double-click to add or remove one. The dashed line includes the preamp.'), rows, pre, level, boost)),
      el('div', { class: 'lab-stack lab-side' }, card('Your presets', mine, el('div', { class: 'lab-row' }, name, btn('Save', () => save(name.value))), el('div', { class: 'lab-row' }, btn('Import', openImport), btn('Copy all', async () => { try { await P.ClipboardAPI.copy(X.exportPresets(L.presets)); setText(told, `Copied ${L.presets.length} ${L.presets.length === 1 ? 'preset' : 'presets'}. Paste them anywhere to keep them.`) } catch { setText(told, 'Spotify didn’t allow copying.') } })), box, told), card('Headphone corrections', ...phonesUi()), card('Output device', devs),
        card('Headphones', cross, note('Crossfeed lets each ear hear a little of the other side, like speakers do. Best for old recordings with hard left and right panning.')), card('Pitch and speed', pitch, pitchNote, rate, msg, keep, note('Double-click a slider to reset it.')))]
  }

  const now = () => { const f = S()?.facts?.(); if (!f?.camelot) return null; const [n, m] = f.key.split(' '), k = LAB_NAMES.indexOf(n); return k < 0 ? null : { k, major: m === 'major', tempo: f.tempo, uri: P.PlayerAPI._state?.item?.uri } }
  const cache = L.store.get('keys', {})
  async function keyOf(uri) { if (cache[uri]) return cache[uri]; try { const t = (await P.RequestBuilder.build().withHost('https://spclient.wg.spotify.com/audio-attributes/v1').withPath(`/audio-analysis/${uri.split(':')[2]}`).withQueryParameters({ format: 'json' }).send()).body?.track; return t && t.key >= 0 ? cache[uri] = [t.key, t.mode, Math.round(t.tempo * 10) / 10] : null } catch { return null } }
  const plays = async () => { const h = await P.PlayHistoryAPI.getContents().catch(() => []); return (h.items ?? h).filter(t => t?.uri?.startsWith('spotify:track:')) }
  const near = (a, b) => a.major === b.major ? [0, 1, 11].includes((labCamelot(a.k, a.major) - labCamelot(b.k, b.major) + 12) % 12) : labCamelot(a.k, a.major) === labCamelot(b.k, b.major)
  const played = (...a) => { const s = L.song(...a); return s ? ` · ${s.plays.toLocaleString()} plays` : '' }
  function keys() {
    let pick = now() ?? { k: 9, major: false }, follow = !!now(), known = [], uri = null; const wheel = svg('svg', { viewBox: '-105 -105 210 210', class: 'lab-wheel', role: 'group', 'aria-label': 'Camelot wheel' }), label = el('p', { class: 'lab-big' }), list = el('div', { class: 'lab-list' }), calc = el('div')
    let from = pick.k * 2 + pick.major, shift = 0
    function draw() {
      wheel.replaceChildren(); for (const major of [true, false]) for (let k = 0; k < 12; k++) { const n = labCamelot(k, major), a = (n / 12) * 2 * Math.PI, r0 = major ? 68 : 36, r1 = major ? 100 : 66, h = Math.PI / 12 - .015, p = (r, t) => `${r * Math.sin(t)},${-r * Math.cos(t)}`, on = pick.k === k && pick.major === major, ok = near(pick, { k, major }), m = (r0 + r1) / 2, choose = () => { pick = { k, major }; follow = false; draw(); mixes() }
        const g = svg('g', { class: `lab-key${on ? ' is-on' : ok ? ' is-ok' : ''}`, tabindex: 0, role: 'button', 'aria-label': `${n}${major ? 'B' : 'A'}, ${labKey(k, major)}`, onclick: choose, onkeydown: e => { if (e.key === 'Enter') choose() } }, svg('path', { d: `M${p(r0, a - h)}A${r0},${r0} 0 0 1 ${p(r0, a + h)}L${p(r1, a + h)}A${r1},${r1} 0 0 0 ${p(r1, a - h)}Z` })); for (const [t, dy, c] of [[`${n}${major ? 'B' : 'A'}`, -1, 'n'], [LAB_NAMES[k] + (major ? '' : 'm'), 8, 's']]) { const x = svg('text', { x: m * Math.sin(a), y: -m * Math.cos(a) + dy, class: c }); x.textContent = t; g.append(x) } wheel.append(g) }
      label.textContent = `${labKey(pick.k, pick.major)} · ${labCamelot(pick.k, pick.major)}${pick.major ? 'B' : 'A'}`
    }
    function mixes() {
      const cur = now(), bpm = cur?.tempo, off = t => bpm ? Math.min(...[.5, 1, 2].map(m => Math.abs(t * m / bpm - 1))) : 0
      const hits = known.filter(t => t.key && t.uri !== cur?.uri && near(pick, { k: t.key[0], major: !!t.key[1] })).sort((a, b) => off(a.key[2]) - off(b.key[2])).slice(0, 60)
      list.replaceChildren(...(hits.length ? hits.map(t => el('div', { class: 'lab-item' }, el('span', {}, el('b', {}, t.name), ' ', t.artists?.[0]?.name ?? ''), el('small', {}, `${labCamelot(t.key[0], t.key[1])}${t.key[1] ? 'B' : 'A'} · ${Math.round(t.key[2])} BPM${played(t.uri, t.name, t.artists?.[0]?.name)}`), btn('Queue', async e => { const b = e.currentTarget; try { await P.PlayerAPI.addToQueue([{ uri: t.uri }]); b.textContent = 'Queued' } catch { b.textContent = 'Failed' } }))) : [note(known.length ? 'None of your tracks fit this key.' : 'Checking the keys of your tracks…')]))
    }
    function calcDraw() {
      const k = from >> 1, major = !!(from & 1), to = ((k + shift) % 12 + 12) % 12, sel = (v, label, fn) => el('select', { 'aria-label': label, onchange: e => fn(+e.target.value) }, [1, 0].flatMap(m => LAB_NAMES.map((_, i) => el('option', { value: i * 2 + m, selected: i * 2 + m === v }, labKey(i, m)))))
      const target = el('select', { 'aria-label': 'To key', onchange: e => { let s = (+e.target.value - k + 12) % 12; shift = s > 6 ? s - 12 : s; calcDraw() } }, LAB_NAMES.map((_, i) => el('option', { value: i, selected: i === to }, labKey(i, major))))
      calc.replaceChildren(el('div', { class: 'lab-row' }, sel(from, 'From key', v => { from = v; calcDraw() }), 'to', target, btn('Use playing track', () => { const n = now(); if (n) { from = n.k * 2 + n.major; calcDraw() } })), slider('Shift', -12, 12, 1, shift, v => `${sgn(v, 0)} semitones`, v => { shift = v }), el('p', { class: 'lab-big' }, `${labCamelot(k, major)}${major ? 'B' : 'A'} → ${labCamelot(to, major)}${major ? 'B' : 'A'} · ${labKey(to, major)}`), note(`Same change by speed alone: ${sgn((2 ** (shift / 12) - 1) * 100)}%`), btn('Hear it at this pitch', () => { L.set({ enabled: true, pitch: shift }) }), ' ', btn('Back to original pitch', () => L.set({ pitch: 0 })))
      calc.querySelector('input').addEventListener('change', calcDraw)
    }
    draw(); calcDraw(); mixes()
    live = () => { const n = now(); if (n && n.uri !== uri) { uri = n.uri; if (follow || !known.length) { pick = n; follow = true } draw(); mixes() } }
    ;(async () => { const mine = (L.fm.data?.topTracks ?? []).filter(t => t[4]).map(([name, a, , , id]) => ({ uri: `spotify:track:${id}`, name, artists: [{ name: a }] })), u = [...new Map([...(await plays()).slice(0, 80), ...mine].map(t => [t.uri, t])).values()].slice(0, 260); for (let i = 0; i < u.length && !gone && labPage === 'keys'; i += 4) { await Promise.all(u.slice(i, i + 4).map(async t => { t.key = await keyOf(t.uri) })); known = u.slice(0, i + 4); mixes() } const e = Object.entries(cache); L.store.set('keys', Object.fromEntries(e.slice(-2000))) })()
    return [area('wheel', card('Camelot wheel', wheel, label, el('div', { class: 'lab-row' }, btn('Follow playing track', () => { const n = now(); if (n) { pick = n; follow = true; draw(); mixes() } })), note('Highlighted neighbours mix smoothly with the chosen key.'))), area('mix', card('Mixes well with it', note('From your recent plays and lifetime favorites, closest tempo first.'), list)), area('calc', card('Key calculator', calc))]
  }

  const DAY = 864e5, dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  function listening() {
    const days = el('div', { class: 'lab-days' }), tl = el('div', { class: 'lab-list' }), ob = el('div'), pal = el('div', { class: 'lab-pal' }), tintBox = el('div')
    let log = {}; try { log = JSON.parse(localStorage.getItem('signal:log')) ?? {} } catch {}
    const max = Math.max(36e5, ...Object.values(log).map(d => d.ms)); for (let i = 29; i >= 0; i--) { const k = dayKey(Date.now() - i * DAY), m = log[k]?.ms ?? 0, t = `${new Date(k + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${Math.round(m / 6e4)} min`; days.append(el('div', { title: t, role: 'img', 'aria-label': t }, el('i', { style: `height:${m ? Math.max(3, m / max * 100) : 0}%` }))) }
    let seen = -1; const line = (n, a, s, u) => el('button', { class: 'lab-item', type: 'button', title: 'Go to track', onclick: () => P.History.push('/track/' + u.split(':')[2]) }, el('small', {}, s), el('span', {}, el('b', {}, n), ' ', a), el('small', {}, played(u, n, a).slice(3)))
    let older = []
    const timeline = () => { if (seen === L.plays.length + older.length) return; seen = L.plays.length + older.length; const out = []; let day = ''; for (const [t, u, n, a] of [...L.plays].reverse().slice(0, 150)) { const d = new Date(t * 1000).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }); if (d !== day) out.push(el('h3', {}, day = d)); out.push(line(n, a, new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), u)) } const have = new Set(L.plays.map(p => p[1])), rest = older.filter(t => !have.has(t.uri)).slice(0, 100); if (rest.length) out.push(el('h3', {}, 'Before Lab was installed'), ...rest.map(t => line(t.name, t.artists?.[0]?.name ?? '', '', t.uri))); tl.replaceChildren(...out) }
    const paletteDraw = () => { pal.replaceChildren(...L.palette.map(c => el('button', { type: 'button', title: `Copy ${c.hex}`, 'aria-label': `Copy ${c.hex}`, style: `background:${c.hex};flex-grow:${1 + c.share * 4}`, onclick: () => P.ClipboardAPI.copy(c.hex) }, el('span', {}, c.hex)))); tintBox.replaceChildren(toggle('Tint Spotify with the album’s color', L.store.get('tint', false), () => { L.tint(!L.store.get('tint', false)); paletteDraw() })) }
    let shown = null; live = () => { timeline(); if (shown !== L.palette) { shown = L.palette; paletteDraw() } }; paletteDraw(); timeline()
    ;(async () => {
      older = await plays(); if (gone) return; timeline(); const count = new Map(); for (const t of older) for (const a of t.artists?.slice(0, 1) ?? []) { const c = count.get(a.uri) ?? { ...a, n: 0 }; c.n++; count.set(a.uri, c) } for (const p of L.plays) if (p[4] && !count.has(p[4])) count.set(p[4], { uri: p[4], name: p[3], n: 1 })
      const life = (L.fm.data?.topArtists ?? []).filter(a => a[3]).map(([name, n, , id]) => ({ uri: `spotify:artist:${id}`, name, n })), top = (life.length ? life : [...count.values()].sort((a, b) => b.n - a.n)).slice(0, 80), pop = L.store.get('pop', {}), D = Spicetify.GraphQL.Definitions.queryArtistOverview; ob.replaceChildren(note(`Looking up ${top.length} artists…`))
      for (let i = 0; i < top.length && !gone; i += 4) await Promise.all(top.slice(i, i + 4).map(async a => { const c = pop[a.uri]; if (c && Date.now() / 1000 - c[1] < 30 * 86400) { a.m = c[0]; return } try { const r = await P.GraphQLLoader(D, { uri: a.uri, locale: '', includePrerelease: false, preReleaseV2: false }), m = r.data?.artistUnion?.stats?.monthlyListeners; if (m != null) { a.m = m; pop[a.uri] = [m, Math.round(Date.now() / 1000)] } } catch {} }))
      L.store.set('pop', pop); if (gone) return; const ok = top.filter(a => a.m != null); if (!ok.length) return ob.replaceChildren(note('Spotify didn’t return listener numbers. Try again later.'))
      const sc = m => Math.max(0, Math.min(100, 100 * (1 - (Math.log10(Math.max(m, 100)) - 2) / 6))), score = ok.reduce((s, a) => s + sc(a.m) * a.n, 0) / ok.reduce((s, a) => s + a.n, 0), by = [...ok].sort((a, b) => a.m - b.m), row = a => el('button', { class: 'lab-item', type: 'button', onclick: () => P.History.push('/artist/' + a.uri.split(':')[2]) }, el('span', {}, el('b', {}, a.name)), el('small', {}, `${a.m.toLocaleString()} listeners · ${Math.round(sc(a.m))}`))
      ob.replaceChildren(el('p', { class: 'lab-score' }, String(Math.round(score)), el('small', {}, ' out of 100')), note(`From ${life.length ? `your ${ok.length} most-played artists ever, weighted by minutes` : `the ${ok.length} artists you’ve played most lately, weighted by plays`}. 0 is about 100 million monthly listeners, 100 is under 100.`), el('div', { class: 'lab-two' }, el('div', {}, el('h3', {}, 'Most obscure'), ...by.slice(0, 6).map(row)), el('div', {}, el('h3', {}, 'Most popular'), ...by.slice(-6).reverse().map(row))))
    })()
    return [el('div', { class: 'lab-stack' }, card('Album colors', pal, tintBox), card('Obscurity score', ob), card('Last 30 days', days, note('Minutes per day, counted since Signal was installed.'))), area('time', card('Timeline', tl))]
  }

  function lifetime() {
    const F = L.fm, head = el('div', { class: 'lab-helper' }), text = el('span'), go = btn('Check now', () => L.syncFm()), box = el('div', { class: 'lab-body-in' }), num = v => (v ?? 0).toLocaleString(); head.append(text, go)
    const bars = (rows, unit = 'min') => { const m = Math.max(1, ...rows.map(r => r[1])); return el('div', { class: 'lab-bars' }, rows.map(([n, v, c]) => el('div', { title: `${n}: ${num(v)} ${unit}, ${num(c)} plays` }, el('span', {}, n), el('i', {}, el('b', { style: `width:${Math.max(.5, v / m * 100)}%` })), el('small', {}, num(v))))) }
    const cols = rows => { const m = Math.max(1, ...rows.map(r => r[1])); return el('div', { class: 'lab-cols' }, rows.map(([n, v]) => el('div', { title: `${n}: ${num(v)} minutes`, role: 'img', 'aria-label': `${n}: ${num(v)} minutes` }, el('i', { style: `height:${v / m * 100}%` }), el('small', {}, n)))) }
    const more = (rows, make, first = 15) => { const w = el('div', { class: 'lab-list' }, rows.slice(0, first).map(make)); if (rows.length > first) { const b = btn(`Show all ${rows.length}`, () => { b.remove(); w.append(...rows.slice(first).map((r, i) => make(r, i + first))) }); return [w, el('div', { class: 'lab-more' }, b)] } return w }
    const open = (type, id, name) => P.History.push(id ? `/${type}/${id}` : `/search/${encodeURIComponent(name)}`)
    let shown = null
    live = () => {
      const D = F.data, ago = D && Math.round((Date.now() - D.at) / 6e4), msg = F.busy ? 'Checking stats.fm…' : F.error ? `${F.error}. ${D ? 'Showing the last numbers.' : ''}` : D ? `stats.fm/${F.user} · checked ${ago < 1 ? 'just now' : ago < 60 ? `${ago} min ago` : ago < 2880 ? `${Math.round(ago / 60)} h ago` : `${Math.round(ago / 1440)} days ago`} · rechecks daily while Spotify is open` : 'No stats.fm numbers yet.'
      if (text.textContent !== msg) text.textContent = msg; go.disabled = F.busy; if (!D || shown === D) return; shown = D
      const keys = Object.keys(F.days).sort(), a = F.days[keys.at(-2)], b = F.days[keys.at(-1)], tile = (n, v, i) => el('div', { class: 'lab-tile' }, el('span', {}, n), el('b', {}, num(v)), el('small', {}, i != null && a ? `+${num(b[i] - a[i])} since ${new Date(keys.at(-2) + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''))
      const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], W = Object.entries(D.weekDays), zero = W.some(([k]) => k === '0'), days = W.map(([k, v]) => [wd[zero ? +k : +k % 7], v[0]])
      box.replaceChildren(
        card('Lifetime', el('div', { class: 'lab-tiles' }, tile('Minutes', D.min, 0), tile('Plays', D.plays, 1), tile('Artists', D.artists, 2), tile('Songs', D.tracks, 3), tile('Albums', D.albums)), note(`That’s ${(D.min / 1440).toFixed(0)} full days of music.`)),
        card('Minutes by year', bars(Object.entries(D.years).map(([y, v]) => [y, ...v]))),
        card('Time of day', cols(Object.entries(D.hours).map(([h, v]) => [h, v[0]])), el('h3', {}, 'Day of the week'), cols(days)),
        card('Genres', more(D.genres, ([n, v, c]) => bars([[n, v, c]]).firstChild), note('Minutes. An artist can count toward several genres, so these add up to more than your total.')),
        card('Artists', more(D.topArtists, ([n, m, c, id], i) => el('button', { class: 'lab-item', type: 'button', onclick: () => open('artist', id, n) }, el('small', {}, i + 1), el('span', {}, el('b', {}, n)), el('small', {}, `${num(m)} min · ${num(c)} plays`)))),
        card('Songs', more(D.topTracks, ([n, a, m, c, id], i) => el('button', { class: 'lab-item', type: 'button', onclick: () => open('track', id, `${n} ${a}`) }, el('small', {}, i + 1), el('span', {}, el('b', {}, n), ' ', a), el('small', {}, `${num(c)} plays · ${num(m)} min`)))))
      const g = [...box.querySelectorAll('.lab-card')].find(c => c.firstChild.textContent === 'Genres'), m = D.genres[0]?.[1] || 1; const scale = () => g.querySelectorAll('.lab-list > div').forEach((r, i) => { r.classList.add('lab-barrow'); r.querySelector('b').style.width = Math.max(.5, D.genres[i][1] / m * 100) + '%' }); scale(); g.querySelector('.lab-more button')?.addEventListener('click', () => setTimeout(scale))
    }
    return [head, box]
  }

  // A saved analysis of the full genre scan. It does not change with the daily stats.fm check.
  function fingerprint() {
    if (!LAB_FP) return [note('No fingerprint has been made yet.')]
    const bars = rows => { const m = Math.max(...rows.map(r => r[1])); return el('div', { class: 'lab-bars lab-bars-wide' }, rows.map(([k, v]) => el('div', {}, el('span', { title: k }, k), el('i', {}, el('b', { style: `width:${Math.max(.5, v / m * 100)}%` })), el('small', {}, `${v}%`)))) }
    const table = t => el('div', { class: 'lab-scroll' }, el('table', { class: 'lab-table' }, el('thead', {}, el('tr', {}, t.cols.map(c => el('th', { class: /^(Genre|Led by)$/.test(c) ? '' : 'is-num' }, c)))), el('tbody', {}, t.rows.map(r => el('tr', {}, r.map((v, i) => el('td', { class: /^(Genre|Led by)$/.test(t.cols[i]) ? '' : 'is-num' }, v)))))))
    const part = s => card(s.title, ...s.text.map(t => el('p', { class: 'lab-text' }, t)), ...(s.bars ? [bars(s.bars)] : []), ...(s.table ? [table(s.table)] : []), ...(s.items ? [el('ul', { class: 'lab-ul' }, s.items.map(([a, b]) => el('li', {}, el('b', {}, a), ' ', b)))] : []), ...(s.note ? [note(s.note)] : []))
    return [el('div', { class: 'lab-helper' }, el('span', {}, LAB_FP.sub + ' A saved snapshot; it doesn’t update daily.')), el('div', { class: 'lab-body-in' }, card('In numbers', el('div', { class: 'lab-tiles' }, LAB_FP.tiles.map(([a, b, c]) => el('div', { class: 'lab-tile' }, el('span', {}, a), el('b', {}, b), el('small', {}, c))))), ...LAB_FP.sections.map(part))]
  }

  // ---------- status: what the sound helper can use on this Mac and what it is doing
  function status() {
    const box = el('div', { class: 'lab-body-in' }), top = el('b'), told = el('small', { class: 'lab-dim' }); let was = '', groups
    const WORD = { ok: 'Working', bad: 'Problem', idle: 'Not needed right now', unknown: 'Unknown' }
    live = () => {
      groups = X.audioStatus({ link: L.link, helper: L.helper, data: L.data, health: L.health, audio: L.audio, dev: L.dev }); const key = JSON.stringify(groups); if (key === was) return; was = key
      const bad = groups.flatMap(g => g[1]).filter(r => r[2] === 'bad'); setText(top, bad.length ? `${bad.length} ${bad.length === 1 ? 'problem' : 'problems'}: ${bad.map(r => r[0]).join(', ')}` : L.link === 'on' ? L.health ? 'No problems found' : 'Asking Signal Audio…' : 'Signal Audio isn’t connected'); top.classList.toggle('is-hot', bad.length > 0)
      box.replaceChildren(...groups.map(([t, rows]) => card(t, el('dl', { class: 'lab-facts' }, rows.map(([n, v, s, help]) => el('div', { class: 'is-' + s, title: help }, el('dt', {}, el('i', { role: 'img', 'aria-label': WORD[s] }), n), el('dd', {}, v, el('small', {}, help))))))))
    }
    return [el('div', { class: 'lab-helper' }, top, btn('Copy report', async () => { try { await P.ClipboardAPI.copy(X.statusText(groups)); setText(told, 'Copied, without the name of your output device.') } catch { setText(told, 'Spotify didn’t allow copying.') } }), told), box]
  }

  // ---------- studio
  function studio() {
    const S = () => L.studio, set = p => { L.setStudio({ on: true, ...p }) }, live1 = [], see = f => { live1.push(f); return f }, pct = v => Math.round(v * 100) + '%', old = () => L.helper && L.helper < 8
    const sl = (label, key, min, max, step, fmt, zero, idx) => { const get = () => idx == null ? S()[key] : S()[key][idx], e = slider(label, min, max, step, get(), fmt, v => { set({ [key]: idx == null ? v : S()[key].map((x, i) => i === idx ? v : x) }) }, zero), out = e.querySelector('b'); see(() => { if (document.activeElement !== e.input) { e.input.value = get(); out.textContent = fmt(+get()) } }); return e }
    const sw = (label, get, fn) => { const b = toggle(label, get(), fn); see(() => b.setAttribute('aria-checked', String(!!get()))); return b }
    const main = sw('Studio is on', () => S().on, () => L.setStudio({ on: !S().on })), ab = el('span', { class: 'lab-ab', role: 'group', 'aria-label': 'Compare' }, btn('With studio', () => set({ bypass: false })), btn('Original', () => set({ bypass: true }))), say = el('p', { class: 'lab-note lab-status' }), bar = el('div', { class: 'lab-bar' }, main, ab, say)
    see(() => { ab.children[0].setAttribute('aria-pressed', String(!S().bypass)); ab.children[1].setAttribute('aria-pressed', String(S().bypass)); const c = L.craft, t = old() ? 'Needs a newer Signal Audio.' : L.link === 'off' && S().on ? 'Signal Audio isn’t running. Open it from your Applications folder.' : c.failed ? `macOS’s voice model isn’t available (${c.failed}, ${c.code}).` : S().on && c.lag > .1 ? `The sound is held back ${(c.lag * 1000).toFixed(0)} ms. Lyrics and the time follow it.` : ''; if (say.textContent !== t) say.textContent = t })
    // slowed + reverb
    const speed = slider('Speed', .5, 1, .01, L.slow.rate, v => v.toFixed(2) + '×', v => L.setSlow(v), 1), so = speed.querySelector('b'); see(() => { if (document.activeElement !== speed.input) { speed.input.value = L.slow.rate; so.textContent = L.slow.rate.toFixed(2) + '×' } })
    const reverb = card('Slowed + reverb', el('div', { class: 'lab-row' }, ...Object.keys(X.MOODS).map(n => btn(n, () => L.mood(n))), btn('Clean', () => { L.setStudio({ ...X.STUDIO, on: false }); L.setSlow(1) })), speed, sw('Keep the pitch (off: it falls, like a record)', () => L.slow.keep, () => L.setSlowKeep(!L.slow.keep)), sl('Reverb', 'reverb', 0, 1, .01, pct, 0), sl('Decay', 'decay', .2, 12, .1, v => v.toFixed(1) + ' s', 2.5), sl('Room size', 'room', 0, 1, .01, pct, .6), sl('Damping', 'damp', 0, 1, .01, pct, .4), sl('Pre-delay', 'pre', 0, 250, 1, v => v.toFixed(0) + ' ms', 20), sl('Reverse reverb', 'reverse', 0, 1, .01, pct, 0), sl('Reverse length', 'reverseTime', .2, 1.5, .05, v => v.toFixed(2) + ' s', .8))
    // stems
    const part = p => () => set({ stems: true, vocals: 1, drums: 1, bass: 1, other: 1, ...p }), stems = card('Vocals, drums, bass, instruments', sw('Take the song apart', () => S().stems, () => set({ stems: !S().stems })), el('div', { class: 'lab-row' }, btn('Karaoke', part({ vocals: 0 })), btn('Only vocals', part({ drums: 0, bass: 0, other: 0 })), btn('No drums', part({ drums: 0 })), btn('Only drums and bass', part({ vocals: 0, other: 0 })), btn('All', part({}))), ...[['Vocals', 'vocals'], ['Drums', 'drums'], ['Bass', 'bass'], ['Instruments', 'other']].map(([n, k]) => { const e = sl(n, k, 0, 1, .01, pct, 1); e.input.addEventListener('input', () => S().stems || set({ stems: true })); return e }), note('The voice is found by macOS’s own neural model, on this Mac. It is made for speech, so some singing styles leave traces. Drums, bass and instruments are split by their shape and leak into each other a little.'))
    const tape = card('Tape', sl('Saturation', 'tape', 0, 1, .01, pct, 0), sl('Wow', 'wow', 0, 1, .01, pct, 0), sl('Flutter', 'flutter', 0, 1, .01, pct, 0))
    const db = v => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB', stereo = card('Stereo', sl('Width', 'width', 0, 2, .01, pct, 1), el('h3', {}, 'Middle (voice, kick, bass)'), ...['Low', 'Mid', 'High'].map((n, i) => sl(n, 'mid', -12, 12, .5, db, 0, i)), el('h3', {}, 'Sides (room, wide guitars, effects)'), ...['Low', 'Mid', 'High'].map((n, i) => sl(n, 'side', -12, 12, .5, db, 0, i)))
    // graphic EQ
    const faders = X.THIRDS.map((t, i) => { const v = el('input', { type: 'range', min: -12, max: 12, step: .5, value: S().bands[i], 'aria-label': `${t} Hz`, title: t + ' Hz', oninput: () => { v.title = `${t} Hz ${db(+v.value)}`; set({ graphic: true, bands: S().bands.map((x, k) => k === i ? +v.value : x) }) }, ondblclick: () => set({ bands: S().bands.map((x, k) => k === i ? 0 : x) }) }); see(() => { if (document.activeElement !== v) v.value = S().bands[i] }); return el('label', {}, v, el('span', {}, t)) })
    const graphic = card('31-band equalizer', el('div', { class: 'lab-row' }, sw('Use it', () => S().graphic, () => set({ graphic: !S().graphic })), btn('Flat', () => set({ bands: Array(31).fill(0) }))), el('div', { class: 'lab-faders' }, ...faders), note('Raising a band first turns everything down by as much, so nothing gets louder than before. Double-click a slider to reset it.')); graphic.classList.add('is-wide')
    // room correction
    const pick = el('input', { type: 'file', accept: '.wav,audio/*', hidden: true, onchange: async () => { const f = pick.files[0]; pick.value = ''; if (!f) return; try { const r = await L.setRoom(f); told.textContent = r.cut ? 'Only the first 2 seconds of the file are used.' : '' } catch (e) { told.textContent = e.message } } }), told = note(''), file = el('span'), roomCard = card('Room correction', el('div', { class: 'lab-row' }, sw('Use it', () => S().room2 && !!L.room(), () => L.room() ? set({ room2: !S().room2 }) : pick.click()), btn('Choose a file', () => pick.click()), btn('Remove', () => L.setRoom(null)), pick), file, told, note('Takes a correction filter as a WAV file, for example one exported from Room EQ Wizard (Export > Filter impulse response). It is turned down so no tone gets louder.')); see(() => { const r = L.room(), t = r ? `${r.name}, ${r.seconds.toFixed(2)} s` : 'No file yet.'; if (file.textContent !== t) file.textContent = t })
    // remembering
    const mem = el('p', { class: 'lab-text' }), song = btn('Remember for this song', () => { L.remember('song'); live() }), artist = btn('For this artist', () => { L.remember('artist'); live() }), drop = btn('Forget', () => { L.forget(); live() }), keep = card('Remember this sound', mem, el('div', { class: 'lab-row' }, song, artist, drop), note('Speed and everything on this page come back by themselves when that song or artist plays, and your usual sound returns after it.')); see(() => { const r = L.recalled, t = r ? `Using what you kept for this ${r.by}.` : 'Nothing kept for this song or artist.'; if (mem.textContent !== t) mem.textContent = t; drop.disabled = !r })
    live = () => live1.forEach(f => f()); return [bar, reverb, stems, el('div', { class: 'lab-stack' }, tape, keep, roomCard), stereo, graphic]
  }
  const PAGES = { sound: ['Sound', sound], studio: ['Studio', studio], eq: ['EQ & pitch', eq], status: ['Status', status], keys: ['Keys', keys], listening: ['Listening', listening], lifetime: ['Lifetime', lifetime], fingerprint: ['Fingerprint', fingerprint] }
  function go(p) { labPage = p; undo.splice(0).forEach(f => f()); live = () => {}; tabs.replaceChildren(...Object.entries(PAGES).map(([k, [t]]) => el('button', { type: 'button', class: k === p ? 'is-on' : '', 'aria-current': k === p ? 'page' : 'false', onclick: () => go(k) }, t))); body.className = 'lab-body lab-' + p; body.replaceChildren(...PAGES[p][1]()); body.scrollTop = 0; L.show(true, p === 'sound' || p === 'eq' || p === 'studio' || p === 'status'); live() }
  const main = root.closest('.Root__main-view') ?? root.parentElement, size = () => { root.style.height = `calc(${main.clientHeight}px / var(--sig-text, 1))` }, ro = new ResizeObserver(size); ro.observe(main); size()
  for (const e of SHADES) window.addEventListener(e, forget)
  go(labPage); const off = L.on(() => { if (!document.hidden) live() }), slow = setInterval(() => { if (!document.hidden) live() }, 1000)
  return () => { gone = true; for (const e of SHADES) window.removeEventListener(e, forget); off(); clearInterval(slow); ro.disconnect(); undo.forEach(f => f()); L.show(false) }
}
function LabApp() { const R = Spicetify.React, ref = R.useRef(null); R.useLayoutEffect(() => labMount(ref.current), []); return R.createElement('section', { className: 'lab-root', ref, 'aria-label': 'Lab' }) }
const render = () => Spicetify.React.createElement(LabApp)
