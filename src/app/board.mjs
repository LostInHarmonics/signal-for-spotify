import { h, iconButton } from './ui.mjs'

/**
 * Panels you can resize, reorder, collapse, hide and pop out. Everything works with the mouse and with the keyboard, and is remembered per page.
 * defs: [{ id, title, w (1-12 columns), h (px, optional), help, build(body, api) -> cleanup? }]. A panel is built the first time it is seen.
 */
export function createBoard(root, id, defs, { state }) {
  const KEY = 'board:' + id, saved = () => state.get(KEY) ?? {}, box = h('div.dna-board'), panels = new Map(), seen = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { seen.unobserve(e.target); e.target.start?.() } }, { rootMargin: '300px' })
  const save = p => state.set(KEY, { ...saved(), ...p }), one = (pid, p) => save({ [pid]: { ...saved()[pid], ...p } })
  const order = () => { const o = saved().order ?? [], ids = defs.map(d => d.id); return [...o.filter(x => ids.includes(x)), ...ids.filter(x => !o.includes(x))] }
  function place() { for (const pid of order()) { const p = panels.get(pid); if (p) box.append(p) } hiddenBar() }
  const move = (pid, by) => { const o = order(), i = o.indexOf(pid), shown = o.filter(x => !saved()[x]?.hidden), j = shown.indexOf(pid) + by; if (j < 0 || j >= shown.length) return; const to = o.indexOf(shown[j]); o.splice(i, 1); o.splice(to, 0, pid); save({ order: o }); place(); panels.get(pid).querySelector('.dna-more')?.focus() }
  const bar = h('div.dna-hidden')
  function hiddenBar() { const off = defs.filter(d => saved()[d.id]?.hidden); bar.replaceChildren(...(off.length ? [h('span', {}, 'Hidden:'), ...off.map(d => h('button.dna-btn', { type: 'button', onclick: () => { one(d.id, { hidden: false }); size(d); hiddenBar() } }, d.title))] : [])); bar.hidden = !off.length }
  function size(d) { const p = panels.get(d.id), o = saved()[d.id] ?? {}; p.style.setProperty('--w', Math.min(12, Math.max(2, o.w ?? d.w))); p.style.height = !o.closed && (o.h ?? d.h) ? (o.h ?? d.h) + 'px' : ''; p.hidden = !!o.hidden; p.classList.toggle('is-closed', !!o.closed); p.querySelector('.dna-fold').setAttribute('aria-expanded', String(!o.closed)) }
  for (const d of defs) {
    const body = h('div.dna-body'), menu = h('div.dna-menu', { role: 'menu', hidden: true }), cols = () => +panel.style.getPropertyValue('--w')
    const item = (text, f, keep) => h('button', { type: 'button', role: 'menuitem', onclick: () => { f(); if (!keep) shut() } }, text), shut = () => { menu.hidden = true; more.setAttribute('aria-expanded', 'false') }
    const more = h('button.dna-icon.dna-more', { type: 'button', title: 'Panel options', 'aria-label': `${d.title}: options`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: e => { e.stopPropagation(); menu.hidden = !menu.hidden; more.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) menu.firstElementChild.focus() } }, '⋯')
    menu.append(item('Move earlier', () => move(d.id, -1), true), item('Move later', () => move(d.id, 1), true), item('Wider', () => { one(d.id, { w: Math.min(12, cols() + 1) }); size(d) }, true), item('Narrower', () => { one(d.id, { w: Math.max(2, cols() - 1) }); size(d) }, true), item('Original size', () => { one(d.id, { w: undefined, h: undefined }); size(d) }), item('Full screen', () => panel.requestFullscreen?.()), ...(window.documentPictureInPicture ? [item('Pop out', () => popOut(panel, body, d))] : []), item('Hide', () => { one(d.id, { hidden: true }); size(d); hiddenBar() }))
    menu.addEventListener('keydown', e => { const l = [...menu.children], i = l.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus() } else if (e.key === 'Escape') { e.stopPropagation(); shut(); more.focus() } }); menu.addEventListener('focusout', e => { if (!menu.contains(e.relatedTarget) && e.relatedTarget !== more) shut() })
    const fold = h('button.dna-fold', { type: 'button', 'aria-expanded': 'true', title: d.help ?? '', onclick: () => { one(d.id, { closed: !saved()[d.id]?.closed }); size(d); if (!saved()[d.id]?.closed) panel.start?.() } }, d.title), grip = h('span.dna-grip', { title: 'Drag to move', 'aria-hidden': 'true' }), corner = h('span.dna-corner', { title: 'Drag to resize', 'aria-hidden': 'true' })
    const extra = h('span.dna-extra'), panel = h('section.dna-panel', { 'aria-label': d.title }, h('header', {}, grip, fold, extra, more, menu), body, corner)
    panel.dataset.id = d.id; panels.set(d.id, panel); size(d)
    panel.start = () => { panel.start = null; panel.stop = d.build(body, { extra, panel }) }
    grip.onpointerdown = e => { e.preventDefault(); grip.setPointerCapture(e.pointerId); panel.classList.add('is-moving'); grip.onpointermove = ev => { const over = document.elementsFromPoint(ev.clientX, ev.clientY).map(x => x.closest?.('.dna-panel')).find(x => x && x !== panel && box.contains(x)); if (!over) return; const r = over.getBoundingClientRect(), after = ev.clientX > r.left + r.width / 2 || ev.clientY > r.top + r.height * 0.75; const ref = after ? over.nextSibling : over; if (ref !== panel && panel.nextSibling !== ref) box.insertBefore(panel, ref) }; grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; panel.classList.remove('is-moving'); save({ order: [...box.querySelectorAll('.dna-panel')].map(x => x.dataset.id) }) } }
    corner.onpointerdown = e => { e.preventDefault(); corner.setPointerCapture(e.pointerId); const r = panel.getBoundingClientRect(), unit = box.clientWidth / 12, z = r.height / panel.offsetHeight || 1; corner.onpointermove = ev => { const w = Math.min(12, Math.max(2, Math.round((ev.clientX - r.left) / z / unit))), tall = Math.max(90, Math.round((ev.clientY - r.top) / z)); panel.style.setProperty('--w', w); panel.style.height = tall + 'px'; panel.pending = { w, h: tall } }; corner.onpointerup = corner.onpointercancel = () => { corner.onpointermove = null; if (panel.pending) one(d.id, panel.pending) } }
  }
  place(); root.append(bar, box); for (const p of panels.values()) seen.observe(p)
  return { box, rebuild(ids) { for (const d of defs) { if (ids && !ids.includes(d.id)) continue; const p = panels.get(d.id); if (p.start) continue; p.stop?.(); p.stop = d.build(p.querySelector('.dna-body'), { extra: p.querySelector('.dna-extra'), panel: p }) } }, reset() { state.set(KEY, undefined); for (const d of defs) size(d); place() }, stop() { seen.disconnect(); for (const p of panels.values()) p.stop?.() } }
}

/** A small always-on-top window, where Spotify's browser allows one. The panel returns when it is closed. */
async function popOut(panel, body, d) {
  try {
    const w = await documentPictureInPicture.requestWindow({ width: Math.max(320, panel.clientWidth), height: Math.max(220, panel.clientHeight) })
    for (const e of document.querySelectorAll('style,link[rel=stylesheet]')) w.document.head.append(e.cloneNode(true)); w.document.documentElement.className = document.documentElement.className; w.document.documentElement.style.cssText = document.documentElement.style.cssText; w.document.body.className = 'dna-root dna-out'; w.document.title = d.title
    const mark = h('p.dna-note', {}, 'Shown in its own window.'); body.replaceWith(mark); w.document.body.append(body); w.addEventListener('pagehide', () => mark.replaceWith(body))
  } catch (e) { window.__sig?.note('popout', e) }
}
