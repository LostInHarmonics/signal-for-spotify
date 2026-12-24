import { h, s, css, tip, tipText, showTip, hideTip, num } from './ui.mjs'

/** Categorical colors in a fixed order, checked for color-blind separation on this app's light and dark backgrounds. */
export const SERIES = { light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] }
export const isLight = () => document.documentElement.classList.contains('sig-light')
export const series = i => SERIES[isLight() ? 'light' : 'dark'][i] ?? css('--spice-misc')
const nice = max => { if (!(max > 0)) return 1; const p = 10 ** Math.floor(Math.log10(max)); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= max) }

// One listener for every chart. It holds them loosely, so a chart whose page is gone can be cleared from memory even if nobody stopped it.
const drawn = new Set(); let listening = false
function recolor() { for (const r of drawn) { const c = r.deref(); c?.box.isConnected ? c.go() : c || drawn.delete(r) } }
/** Redraws a chart when its box changes size or the colors change. Returns a cleanup, and also stops by itself once its page is gone. */
export function fit(box, draw) {
  let w = 0, t = 0, shown = false; const go = () => { if (box.clientWidth) draw(box.clientWidth, box.clientHeight) }, ro = new ResizeObserver(() => { if (box.isConnected) shown = true; else if (shown) { ro.disconnect(); drawn.delete(ref); return }; if (Math.abs(box.clientWidth - w) < 2 && Math.abs(box.clientHeight - t) < 2) return; w = box.clientWidth; t = box.clientHeight; go() }), me = box.chart = { box, go }, ref = new WeakRef(me)
  if (!listening) { listening = true; addEventListener('signal:colors', recolor) } drawn.add(ref); for (const r of drawn) if (!r.deref()) drawn.delete(r); ro.observe(box); go(); setTimeout(() => { if (!shown && !box.isConnected) { ro.disconnect(); drawn.delete(ref) } }, 8000)      // its answer came after the page had gone
  return () => { ro.disconnect(); drawn.delete(ref) }
}

/** One line or filled area per measure, one shared scale. points: [{ label, value|null }]. Gaps in the data stay gaps. */
export function lineChart(points, { area = true, format = num, height = 150, onclick, marks = [], from0 = true, name = '', axis = format } = {}) {
  const box = h('div.dna-chart', { style: { height: height + 'px' }, role: 'img', 'aria-label': `${name}: ${points.length} points from ${points[0]?.label} to ${points.at(-1)?.label}` })
  box.stop = fit(box, (W, H) => {
    const have = points.map(p => p.value).filter(v => v !== null && v !== undefined), top = nice(Math.max(...have, 0)), low = from0 ? 0 : Math.min(...have), L = Math.max(24, ...[0, 0.5, 1].map(t => axis(low + (top - low) * t).length * 6.7 + 10)), B = 18, iw = W - L - 6, ih = H - B - 8, x = i => L + (points.length > 1 ? i / (points.length - 1) : 0.5) * iw, y = v => 8 + ih - (v - low) / (top - low || 1) * ih, runs = []
    points.forEach((p, i) => { if (p.value === null || p.value === undefined) return runs.push([]); (runs.at(-1) ?? runs[runs.push([]) - 1]).push([x(i), y(p.value)]) })
    const g = s('svg', { width: W, height: H }), line = r => 'M' + r.map(p => p.map(v => v.toFixed(1)).join()).join('L')
    for (const t of [0, 0.5, 1]) { const v = low + (top - low) * t; g.append(s('line', { x1: L, x2: W - 6, y1: y(v), y2: y(v), class: 'dna-grid' }), s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, axis(v))) }
    const step = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(iw / 84)))); points.forEach((p, i) => { if (i % step === 0 && x(i) < W - 40) g.append(s('text', { x: x(i), y: H - 4, 'text-anchor': i ? 'middle' : 'start' }, p.short ?? p.label)) })
    for (const m of marks) { const i = points.findIndex(p => p.key === m.key); if (i >= 0) g.append(s('line', { x1: x(i), x2: x(i), y1: 4, y2: 8 + ih, class: 'dna-mark' })) }
    for (const r of runs.filter(q => q.length)) { if (area && r.length > 1) g.append(s('path', { d: `${line(r)}L${r.at(-1)[0]},${8 + ih}L${r[0][0]},${8 + ih}Z`, class: 'dna-area' })); g.append(r.length > 1 ? s('path', { d: line(r), class: 'dna-lineplot' }) : s('circle', { cx: r[0][0], cy: r[0][1], r: 3, class: 'dna-dot' })) }
    const cross = s('line', { y1: 8, y2: 8 + ih, class: 'dna-cross', visibility: 'hidden' }), dot = s('circle', { r: 4, class: 'dna-dot', visibility: 'hidden' }); g.append(cross, dot); box.replaceChildren(g)
    const at = e => { const r = box.getBoundingClientRect(), z = r.width / W; return Math.max(0, Math.min(points.length - 1, Math.round(((e.clientX - r.left) / z - L) / iw * (points.length - 1)))) }
    const point = (i, cx, cy) => { const p = points[i], ok = p.value !== null && p.value !== undefined; cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible'); dot.setAttribute('visibility', ok ? 'visible' : 'hidden'); if (ok) { dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(p.value)) } showTip(tipText(p.label, ok ? format(p.value) : 'No plays on record', p.extra), cx, cy) }; let on = -1
    box.onpointermove = e => { on = at(e); point(on, e.clientX, e.clientY) }
    box.tabIndex = 0; box.onkeydown = e => { const n = points.length, to = { ArrowRight: on + 1, ArrowLeft: on < 0 ? n - 1 : on - 1, Home: 0, End: n - 1 }[e.key]; if (to !== undefined && n) { e.preventDefault(); on = Math.max(0, Math.min(n - 1, to)); const r = box.getBoundingClientRect(), z = r.width / W; point(on, r.left + x(on) * z, r.top + 20) } else if ((e.key === 'Enter' || e.key === ' ') && onclick && on >= 0) { e.preventDefault(); onclick(points[on]) } else if (e.key === 'Escape') box.onpointerleave() }; box.onblur = () => box.onpointerleave()
    box.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); hideTip() }; box.onclick = onclick ? e => onclick(points[at(e)]) : null; box.classList.toggle('is-click', !!onclick)
  })
  return box
}
/** Upright bars. bars: [{ label, value, tip? }]. */
export function columns(bars, { height = 110, format = num, every = 1 } = {}) { const top = Math.max(...bars.map(b => b.value), 1e-9); return h('div.dna-columns', { style: { height: height + 'px' } }, bars.map((b, i) => tip(h('div', { tabindex: 0, 'aria-label': `${b.label}: ${format(b.value)}` }, h('i', { style: { height: b.value / top * 100 + '%' } }), h('small', {}, i % every ? '' : b.short ?? b.label)), () => tipText(b.label, format(b.value), b.tip)))) }

/** Up to 7 named layers over time, widest where you played most. What they leave out is said in words, not drawn. */
export function river({ months, bands, rest }, { height = 280, format = num, onpick, share = false } = {}) {
  const layers = bands.slice(0, 7).map((b, i) => ({ ...b, color: () => series(i) })), all = months.map((_, i) => rest[i] + bands.reduce((a, b) => a + b.values[i], 0)), box = h('div.dna-chart', { style: { height: height + 'px' }, role: 'img', 'aria-label': 'Listening over time by ' + layers.map(b => b.n).join(', ') }), sum = l => l.reduce((a, b) => a + b, 0)
  box.stop = fit(box, (W, H) => {
    const ih = H - 18, val = (l, i) => share ? (all[i] ? l.values[i] / all[i] : 0) : l.values[i], sums = months.map((_, i) => sum(layers.map(l => val(l, i)))), max = Math.max(...sums, 1e-9), x = i => i / Math.max(1, months.length - 1) * W, g = s('svg', { width: W, height: H }), acc = sums.map(v => (max - v) / 2)
    const curve = p => p.map((q, i) => { if (!i) return `${q[0].toFixed(1)},${q[1].toFixed(1)}`; const m = ((p[i - 1][0] + q[0]) / 2).toFixed(1); return `C${m},${p[i - 1][1].toFixed(1)} ${m},${q[1].toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}` }).join(''), names = []
    for (const l of layers) {
      const lo = acc.slice(); months.forEach((_, i) => { acc[i] += val(l, i) })
      const path = s('path', { d: `M${curve(acc.map((v, i) => [x(i), v / max * ih]))}L${curve(lo.map((v, i) => [x(i), v / max * ih]).reverse())}Z`, fill: l.color(), class: 'dna-band' }); g.append(path)
      path.addEventListener('pointermove', e => { const r = box.getBoundingClientRect(), i = Math.max(0, Math.min(months.length - 1, Math.round((e.clientX - r.left) / r.width * (months.length - 1)))); showTip(tipText(l.n, `${months[i]}: ${format(l.values[i])}`, all[i] ? `${Math.round(l.values[i] / all[i] * 100)}% of that month` : null), e.clientX, e.clientY) }); path.addEventListener('pointerleave', hideTip); if (onpick && l.i !== undefined) path.addEventListener('click', () => onpick(l))
      // a name goes where the band stays thick enough for its whole width
      const half = Math.ceil((l.n.length * 3.4 + 6) / (W / months.length)); let at = -1, best = 15; for (let i = half; i < months.length - half; i++) { let top = -Infinity, bottom = Infinity; for (let k = i - half; k <= i + half; k++) { top = Math.max(top, lo[k]); bottom = Math.min(bottom, acc[k]) } const room = (bottom - top) / max * ih; if (room > best) { best = room; at = i; names[layers.indexOf(l)] = (top + bottom) / 2 / max * ih } }
      if (at >= 0) names.push(s('text', { x: x(at), y: names[layers.indexOf(l)] + 4, 'text-anchor': 'middle', class: 'dna-on' }, l.n))
    }
    g.append(...names.filter(n => n instanceof Node))
    const step = Math.max(1, Math.ceil(months.length / Math.max(2, Math.floor(W / 90)))); months.forEach((m, i) => { if (i % step === 0 && x(i) < W - 40) g.append(s('text', { x: x(i), y: H - 4, 'text-anchor': i ? 'middle' : 'start' }, m)) }); box.replaceChildren(g)
  })
  return [box, legend(layers.map(l => [l.color, l.n])), h('p.dna-note', {}, `These ${layers.length} make up ${Math.round(sum(layers.map(l => sum(l.values))) / sum(all) * 100)}% of all your minutes. The rest is spread too thin to draw.`)]
}
export const legend = items => h('div.dna-legend', {}, items.map(([c, n]) => h('span', {}, h('i', { style: { background: c() } }), n)))

/** One square per day, a column per week, one row of months per year. Color is one hue, stronger = more. Days before the first and after the last play are left blank. */
export function calendar({ first, minutes, plays }, { onpick, marks = [] } = {}) {
  const box = h('div.dna-cal'), DAY = 864e5, t0 = Date.parse(first + 'T00:00:00Z'), y0 = +first.slice(0, 4), y1 = new Date(t0 + (minutes.length - 1) * DAY).getUTCFullYear(), sorted = Float32Array.from(minutes).filter(v => v > 0).sort(), cut = [0.25, 0.5, 0.75, 0.92].map(q => sorted[Math.floor(q * (sorted.length - 1))] ?? 0), level = v => v <= 0 ? 0 : 1 + cut.filter(c => v > c).length, tints = [0, 0.22, 0.42, 0.62, 0.82, 1]
  for (let y = y1; y >= y0; y--) {
    const c = h('canvas', { role: 'img', tabindex: 0, 'aria-label': `${y}: listening per day` }), row = h('div.dna-year', {}, h('b', {}, y), c), start = Date.UTC(y, 0, 1), lead = (new Date(start).getUTCDay() + 6) % 7, days = Math.round((Date.UTC(y + 1, 0, 1) - start) / DAY); let cell = 0
    const at = e => { const r = c.getBoundingClientRect(), z = r.width / c.clientWidth || 1, col = Math.floor((e.clientX - r.left) / z / cell), rw = Math.floor((e.clientY - r.top) / z / cell), d = col * 7 + rw - lead, k = Math.round((start - t0) / DAY) + d; return d >= 0 && d < days && rw < 7 && k >= 0 && k < minutes.length ? { k, day: new Date(start + d * DAY).toISOString().slice(0, 10) } : null }
    row.stop = fit(row, () => { const w = c.clientWidth, dpr = devicePixelRatio || 1; cell = w / 53.2; c.style.height = cell * 7 + 'px'; c.width = w * dpr; c.height = cell * 7 * dpr; const g = c.getContext('2d'); g.scale(dpr, dpr); const hot = css('--spice-button'), dim = css('--spice-highlight'), set = new Set(marks); for (let d = 0; d < days; d++) { const k = Math.round((start - t0) / DAY) + d; if (k < 0 || k >= minutes.length) continue; const i = d + lead, X = Math.floor(i / 7) * cell, Y = (i % 7) * cell, l = level(minutes[k]); g.globalAlpha = 1; g.fillStyle = dim; g.fillRect(X, Y, cell - 1.5, cell - 1.5); if (l) { g.globalAlpha = tints[l]; g.fillStyle = hot; g.fillRect(X, Y, cell - 1.5, cell - 1.5) } if (set.has(k)) { g.globalAlpha = 1; g.strokeStyle = css('--spice-text'); g.lineWidth = 1.5; g.strokeRect(X + 0.5, Y + 0.5, cell - 2.5, cell - 2.5) } } })
    c.onpointermove = e => { const p = at(e); p ? showTip(tipText(p.day, plays[p.k] ? `${Math.round(minutes[p.k])} minutes, ${plays[p.k]} plays` : 'No plays on record'), e.clientX, e.clientY) : hideTip() }; c.onpointerleave = hideTip; c.onclick = e => { const p = at(e); if (p) onpick?.(p.day) }; box.append(row)
  }
  box.append(h('div.dna-legend', {}, h('span', {}, 'Less'), ...[0.22, 0.42, 0.62, 0.82, 1].map(a => h('i', { style: { background: 'var(--spice-button)', opacity: a } })), h('span', {}, `More (top shade: over ${Math.round(cut[3])} min a day)`)))
  box.stop = () => { for (const r of box.children) r.stop?.() }
  return box
}
