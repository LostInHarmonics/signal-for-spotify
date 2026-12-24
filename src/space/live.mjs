import { h, css, write } from '../app/ui.mjs'
import { fit } from '../app/charts.mjs'

/** Shared by the workspace's panels: the player, live sound, and small displays. */
export const P = () => Spicetify.Platform.PlayerAPI, lab = () => window.__lab, events = () => P()._events ?? P().getEvents?.()
export const now = () => { const i = P()._state?.item; return i ? { uri: i.uri, id: i.uri.split(':')[2], n: i.name, a: (i.artists ?? []).map(x => x.name).join(', '), ar: (i.artists ?? []).map(x => x.uri?.split(':')[2]).filter(Boolean), im: window.__space.cover(i) } : null }
/** Runs f when the song or play state changes, and once now. Returns a cleanup. */
export const onPlayer = f => { const e = events(); e?.addListener?.('update', f); f(); return () => e?.removeListener?.('update', f) }
/** Live measurements while the panel exists. f(data) for every reading, at least every `seconds`; data is null while nothing plays. */
export const onSound = (f, seconds = 0.04) => { const L = lab(); if (!L?.watch) return () => {}; let last = 0; const stop = L.watch(seconds), off = L.on(() => { const t = performance.now(); if (t - last >= seconds * 800 || !L.data?.flow) { last = t; f(L.data) } }); f(L.data); return () => { stop(); off() } }
export const all = (...l) => () => l.flat().forEach(f => f?.())
/** Runs f on every change of the sound settings, and once now. */
export const onLab = (f, frames = 0) => { const L = lab(); if (!L) return () => {}; let last = 0; f(); return L.on(frame => { if (frame) { const t = performance.now(); if (!frames || t - last < frames) return; last = t } f() }) }
/** A canvas that follows its panel's size. draw(g, W, H) */
export function screen(height, draw, name) { const c = h('canvas', { role: 'img', 'aria-label': name, style: { width: '100%', height: height ? height + 'px' : '100%', display: 'block' } }), box = h('div', { style: { height: height ? height + 'px' : '100%', minHeight: '110px' } }, c); let W = 0, H = 0, r = 1; const go = () => { const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); if (W) draw(g, W, H) }, stop = fit(box, (w, t) => { r = (devicePixelRatio || 1) * (c.currentCSSZoom || 1); W = w; H = t; c.width = W * r; c.height = H * r; go() }); return { box, go, stop } }
/** Drawn while there is nothing to show. */
export const hint = (g, W, H, text = 'Play something to see it here.') => { g.font = '13px system-ui'; g.fillStyle = css('--spice-subtext'); g.textAlign = 'center'; g.fillText(text, W / 2, H / 2 - 4); g.textAlign = 'left' }
export const words = (title, value) => { const b = h('b', {}, value ?? '–'); return { e: h('div.dna-metric', {}, h('span', {}, title), b), set: v => write(b, v) } }

