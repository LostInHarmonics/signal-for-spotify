/** Small building blocks. No framework: elements are made once and updated in place. */
const SVG = 'http://www.w3.org/2000/svg'
const fill = (e, props, kids) => {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? e.style.setProperty(p, x) : e.style[p] = x
    else if (k in e && !(e instanceof SVGElement) && !['list', 'form', 'type', 'role'].includes(k)) e[k] = v
    else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false))
  return e
}
export const h = (tag, props, ...kids) => { const [name, ...cls] = tag.split('.'), e = document.createElement(name); if (cls.length) e.className = cls.join(' '); return fill(e, props, kids) }
export const s = (tag, props, ...kids) => fill(document.createElementNS(SVG, tag), props, kids)
/** Fills a box, leaving out anything that is null, false or empty. */
export const put = (e, ...kids) => e.replaceChildren(...kids.flat(9).filter(k => k !== null && k !== undefined && k !== false && k !== ''))
/** A color of the current scheme. Remembered until the colors change, because graphs ask on every frame. */
const shades = new Map()
for (const e of ['signal:colors', 'signal:tint']) globalThis.window?.addEventListener(e, () => shades.clear(), true)
export const css = name => { let v = shades.get(name); if (v === undefined) shades.set(name, v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()); return v }

/** Writes text only when it changed, and into the text that is already there. Replacing it makes the browser recheck the styles of everything around it. */
export function write(e, t) { t = String(t); const n = e.firstChild; if (n && n === e.lastChild && n.nodeType === 3) { if (n.data !== t) n.data = t } else if (e.textContent !== t) e.textContent = t }

// ---------- numbers and dates
const nf = (d, min = 0) => new Intl.NumberFormat('en', { maximumFractionDigits: d, minimumFractionDigits: min }), N0 = nf(0)
export const num = (v, d) => v === null || v === undefined || Number.isNaN(v) ? '–' : d !== undefined ? nf(d).format(v) : Math.abs(v) >= 100 ? N0.format(v) : nf(Math.abs(v) >= 10 ? 1 : 2).format(v)
export const pct = (v, d = 0) => v === null || v === undefined || Number.isNaN(v) ? '–' : nf(v > 0 && v < 0.01 ? Math.max(1, d) : d).format(v * 100) + '%'
export const mins = m => m === null || m === undefined || Number.isNaN(m) ? '–' : m >= 6000 ? N0.format(m / 60) + ' h' : m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : m >= 1 ? Math.round(m) + ' min' : m > 0 ? '<1 min' : '0 min'
/** Short form for axes. */
export const axisMins = v => v >= 60 ? num(v / 60, v < 600 ? 1 : 0) + ' h' : num(v, 0) + ' m'
export const count = (n, one, many = one + 's') => `${N0.format(n)} ${n === 1 ? one : many}`
export const date = (t, o = { day: 'numeric', month: 'short', year: 'numeric' }) => t === null || t === undefined || !Number.isFinite(t) ? '–' : new Date(t).toLocaleDateString('en', o)
export const monthName = key => { const [y, m] = key.split('-'); return new Date(+y, +m - 1, 1).toLocaleDateString('en', { month: 'short', year: 'numeric' }) }
export const clockTime = t => new Date(t).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
export const lasts = ms => { if (ms == null) return '–'; const t = Math.round(ms / 1000); return t >= 3600 ? `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }

// ---------- controls
export const button = (text, onclick, { title, cls = '', ...rest } = {}) => h('button.dna-btn' + cls, { type: 'button', onclick, title, 'aria-label': rest.label, ...rest }, text)
export const iconButton = (glyph, label, onclick) => h('button.dna-icon', { type: 'button', title: label, 'aria-label': label, onclick }, glyph)
export function segmented(label, options, value, onpick) {
  const box = h('div.dna-seg', { role: 'group', 'aria-label': label })
  const draw = v => put(box, ...options.map(([id, text, title]) => h('button', { type: 'button', title, 'aria-pressed': String(id === v), onclick: () => { draw(id); onpick(id) } }, text)))
  draw(value); box.set = draw
  return box
}
export const select = (label, options, value, onpick) => h('select.dna-select', { 'aria-label': label, title: label, onchange: e => onpick(e.target.value) }, options.map(([id, text]) => h('option', { value: id, selected: String(id) === String(value) }, text)))
export const toggle = (text, on, onflip, title) => { const b = h('button.dna-toggle', { type: 'button', role: 'switch', 'aria-checked': String(!!on), title, onclick: () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); onflip(v) } }, h('i'), text); return b }
export function slider(label, { min, max, step = 1, value, show = String }, oninput, onchange) {
  const out = h('b', {}, show(value)), i = h('input', { type: 'range', min, max, step, value, 'aria-label': label, oninput: () => { out.textContent = show(+i.value); oninput?.(+i.value) }, onchange: () => onchange?.(+i.value) })
  const e = h('label.dna-slide', {}, h('span', {}, label), i, out); e.input = i
  return e
}

// ---------- tooltip: one for the whole app, for mouse and keyboard
let tipBox = null
export function hideTip() { tipBox?.remove(); tipBox = null }
export function showTip(content, x, y) {
  tipBox ??= h('div.dna-tip', { role: 'tooltip', popover: 'manual' }); put(tipBox, ...[content].flat())
  if (!tipBox.isConnected) { document.body.append(tipBox); tipBox.showPopover() }      // in the top layer, so it is also seen over a tile that fills the window
  const r = tipBox.getBoundingClientRect(); tipBox.style.left = Math.max(6, Math.min(innerWidth - r.width - 6, x + 14)) + 'px'; tipBox.style.top = (y + r.height + 20 > innerHeight ? Math.max(6, y - r.height - 12) : y + 16) + 'px'
}
/** Shows content() next to the pointer, or next to the element when it has keyboard focus. */
export function tip(e, content) {
  const at = ev => showTip(content(), ev.clientX, ev.clientY)
  e.addEventListener('pointerenter', at); e.addEventListener('pointermove', at); e.addEventListener('pointerleave', hideTip)
  e.addEventListener('focus', () => { if (e.matches(':focus-visible')) { const r = e.getBoundingClientRect(); showTip(content(), r.left, r.bottom - 10) } }); e.addEventListener('blur', hideTip)
  return e
}
export const tipText = (title, ...lines) => [h('b', {}, title), ...lines.filter(Boolean).map(l => h('span', {}, l))]

// ---------- states every panel can be in
export const skeleton = (rows = 5) => h('div.dna-skeleton', { 'aria-hidden': 'true' }, Array.from({ length: rows }, (_, i) => h('i', { style: { width: 92 - (i * 17) % 50 + '%' } })))
export const empty = (text, action) => h('div.dna-empty', {}, h('p', {}, text), action)
/** What went wrong in words. Messages of our own carry a code; anything else is technical and goes to System instead. */
export const human = e => e?.message && (typeof e.code === 'string' || !/https?:|_ERROR|Error:|undefined|null|is not |cannot |failed to/i.test(e.message)) ? e.message : 'That didn’t work this time.'
export const failed = (e, retry) => h('div.dna-empty', { role: 'alert' }, h('p', {}, human(e)), retry && button('Try again', retry))
/** Runs work() for a box: shows a skeleton if it takes a moment, then the result or the problem. Only the newest run may draw. */
export function load(box, work, draw, { rows = 5 } = {}) {
  const run = box.run = {}, wait = setTimeout(() => { if (box.run === run) put(box, skeleton(rows)) }, box.childElementCount ? 350 : 0)
  box.setAttribute('aria-busy', 'true')
  return work().then(v => { if (box.run !== run) return; const out = draw(v); if (out) put(box, ...[out].flat(9).filter(Boolean)) }).catch(e => { if (box.run === run && e?.code !== 'cancelled') { put(box, failed(e, () => load(box, work, draw, { rows }))); if (!e?.code) window.__sig?.note('page', e) } }).finally(() => { clearTimeout(wait); if (box.run === run) box.removeAttribute('aria-busy') })
}
let toastTimer
export function toast(text) { document.getElementById('sig-toast')?.remove(); clearTimeout(toastTimer); const t = h('div', { id: 'sig-toast', role: 'status', popover: 'manual' }, text); document.body.append(t); t.showPopover(); toastTimer = setTimeout(() => document.getElementById('sig-toast')?.remove(), 2600) }

// ---------- lists and tables
export const art = (src, name, round) => h('span.dna-art' + (round ? '.is-round' : ''), {}, src ? h('img', { src, alt: '', loading: 'lazy', decoding: 'async', onerror: e => e.target.remove() }) : null)
export const label = x => x?.n ?? 'Unknown name'
/** Ranked rows with a bar. rows: [{ n, a?, im?, value, text, onclick?, menu? }]. */
export function ranked(rows, { round = false, pictures = true, limit = 10, more = true } = {}) {
  const box = h('div.dna-ranked'), top = Math.max(...rows.map(r => r.value), 1e-9)
  const draw = n => put(box, ...rows.slice(0, n).map((r, i) => h(r.onclick ? 'button.dna-row' : 'div.dna-row', { type: r.onclick && 'button', onclick: r.onclick, title: r.title }, h('span.dna-n', {}, i + 1), pictures && art(r.im, r.n, round), h('span.dna-name', {}, h('b', {}, label(r)), r.a && h('small', {}, r.a)), h('span.dna-bar', {}, h('i', { style: { width: Math.max(0.5, r.value / top * 100) + '%' } })), h('span.dna-val', {}, r.text))), more && rows.length > n ? button(`Show ${Math.min(rows.length, 100) - n} more`, () => draw(100), { cls: '.is-quiet' }) : null)
  draw(limit)
  return box
}
/** cols: [{ id, name, get, show?, num? }]. Click a heading to sort. */
export function table(cols, rows, { sort = null, limit = 60, onrow } = {}) {
  let by = sort?.[0] ?? null, down = sort?.[1] !== 'up', n = limit
  const box = h('div.dna-scroll')
  function draw() {
    const c = cols.find(x => x.id === by), list = c ? rows.slice().sort((a, b) => { const x = c.get(a), y = c.get(b), none = v => v === null || v === undefined || Number.isNaN(v); if (none(x) || none(y)) return none(x) - none(y); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * (down ? -1 : 1) }) : rows
    put(box, h('table.dna-table', {}, h('thead', {}, h('tr', {}, cols.map(x => h('th' + (x.num ? '.is-num' : ''), { scope: 'col', 'aria-sort': x.id === by ? (down ? 'descending' : 'ascending') : 'none' }, x.sort === false ? x.name : h('button', { type: 'button', title: x.help ?? `Sort by ${x.name.toLowerCase()}`, onclick: () => { down = by === x.id ? !down : !!x.num; by = x.id; draw() } }, x.name, x.id === by ? (down ? ' ↓' : ' ↑') : ''))))),
      h('tbody', {}, list.slice(0, n).map(r => h('tr', onrow ? { tabindex: 0, onclick: () => onrow(r), onkeydown: e => { if (e.key === 'Enter') onrow(r) } } : {}, cols.map(x => h('td' + (x.num ? '.is-num' : ''), {}, x.show ? x.show(r) : x.get(r) ?? '–')))))), ...(list.length > n ? [button(`Show more (${num(list.length - n)} left)`, () => { n += 200; draw() }, { cls: '.is-quiet' })] : []))
  }
  draw()
  return box
}
export const note = (...t) => h('p.dna-note', {}, ...t)
export const row = (...kids) => h('div.dna-line', {}, ...kids)
/** Lets the user save a file they asked for. */
export function download(name, data, type = 'text/plain') { const a = h('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); toast(`Saved ${name} to Downloads`) }
export const pickFiles = (accept, multiple) => new Promise(ok => { const i = h('input', { type: 'file', accept, multiple, onchange: () => ok([...i.files]), oncancel: () => ok([]) }); i.click() })

/** Asks before anything that changes the Spotify account or replaces data. Resolves true only on the confirming button. */
export function confirmBox(title, lines, yes) {
  return new Promise(ok => { const d = h('dialog.dna-dialog', { onclose: () => { d.remove(); ok(d.returnValue === 'yes') } }, h('h2', {}, title), ...[lines].flat().map(l => typeof l === 'string' ? h('p', {}, l) : l), row(button('Cancel', () => d.close('no')), button(yes, () => d.close('yes'), { cls: '.is-main' }))); document.body.append(d); d.showModal() })
}
export function promptBox(title, fields, yes = 'Save') {
  return new Promise(ok => { const inputs = fields.map(f => f.long ? h('textarea', { rows: 5, value: f.value ?? '', placeholder: f.hint ?? '' }) : h('input', { type: f.type ?? 'text', value: f.value ?? '', placeholder: f.hint ?? '' })), d = h('dialog.dna-dialog', { onclose: () => { d.remove(); ok(d.returnValue === 'yes' ? inputs.map(i => i.value) : null) }, onkeydown: e => e.stopPropagation() }, h('h2', {}, title), ...fields.map((f, i) => h('label.dna-field', {}, h('span', {}, f.label), inputs[i])), row(button('Cancel', () => d.close('no')), button(yes, () => d.close('yes'), { cls: '.is-main' }))); document.body.append(d); d.showModal(); inputs[0]?.focus() })
}

/**
 * Pages are drawn in a layer beside Spotify's own scroll area, not inside it. That area's scrollbar measures everything again whenever anything inside it changes,
 * which a live meter does 25 times a second: it was more than half of the page's processor time.
 */
export function lift(section) { const main = section.closest('.Root__main-view'); if (!main) return { outer: section, down() {} }; const outer = h('section.sig-app.sig-lift', { 'aria-label': section.getAttribute('aria-label') }); main.append(outer); return { outer, down: () => outer.remove() } }
/** Every Signal page sits in the same frame: the shared sidebar, a heading with the page's own controls beside it, and the page. */
export function frame(section, app, cls) {
  const { outer, down } = lift(section), root = h('div.' + cls), title = h('h1'), slot = h('div.sig-acts'), head = h('header.sig-head', {}, title, slot); outer.replaceChildren(root); root.append(head); let off = null; const add = () => { off ??= window.__space?.nav(outer, app) }; add(); addEventListener('signal:space-ready', add)
  const main = outer.closest('.Root__main-view') ?? outer.parentElement, size = () => { root.style.height = `calc(${main.clientHeight}px / var(--sig-text, 1))` }, ro = new ResizeObserver(size); ro.observe(main); size()
  return { root, outer, head, slot, /** Names the page and marks it in the sidebar. */ at(page, name) { title.textContent = name ?? (window.__space?.title(app, page) || ''); window.__space?.at(app, page) }, stop() { off?.(); down(); ro.disconnect(); removeEventListener('signal:space-ready', add) } }
}
