import { test } from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'
const code = n => readFileSync(new URL(`../constellation-fix/${n}`, import.meta.url), 'utf8')
const settle = async () => { for (let i = 0; i < 40; i++) await null }
/** Runs one of the add-ons with a made-up clock, timers, pictures, canvases and storage. */
function world(file, saved = new Map()) {
  const w = {}, made = [], timers = [], sheets = [], frames = [], writes = []; let now = 1000
  const fetch = (url, { signal }) => new Promise((ok, no) => { const m = { url, closed: false, arrive: () => ok({ ok: true, blob: async () => m }), fail: () => ok({ ok: false, status: 404 }) }; made.push(m); signal.addEventListener('abort', () => no(Error('stopped'))) }), createImageBitmap = async (m, size) => { m.size = size.resizeWidth ?? 'full'; return { close() { m.closed = true } } }
  const setT = (f, ms) => { timers.push({ f, at: now + ms }); return timers.length }, clearT = i => { if (i) timers[i - 1] = null }
  const go = async ms => { now += ms; for (let i = 0; i < timers.length; i++) { const t = timers[i]; if (t && t.at <= now) { timers[i] = null; t.f() } } await settle() }
  const canvas = () => { const c = { width: 300, height: 150, getContext: () => new Proxy({}, { get: (t, k) => k in t ? t[k] : (...a) => { writes.push([k, ...a]) }, set: (t, k, v) => { t[k] = v; return true } }) }; sheets.push(c); return c }
  const req = (o, value) => { queueMicrotask(() => o.onsuccess?.()); o.result = value; return o }
  const indexedDB = { open: () => req({}, { close() {}, transaction: () => { const t = { objectStore: () => ({ get: k => req({}, saved.get(k)), put: (v, k) => { saved.set(k, new Map(v)); queueMicrotask(() => t.oncomplete?.()) } }) }; return t } }) }
  new Function('window', 'fetch', 'createImageBitmap', 'performance', 'setTimeout', 'clearTimeout', 'document', 'requestAnimationFrame', 'indexedDB', code(file))(w, fetch, createImageBitmap, { now: () => now }, setT, clearT, { createElement: canvas, hidden: false }, f => { frames.push(f); return frames.length }, indexedDB)
  return { w, C: w.__cstCovers, made, go, frames, timers, sheets, writes, saved, waiting: () => timers.filter(Boolean).length }
}
const items = n => Array.from({ length: n }, (_, i) => ({ uri: `spotify:artist:${i}`, type: 'artist', monogram: 'A' + i, x: i, y: 0 }))
const addresses = l => new Map(l.map(x => [x.uri, 'https://i/' + x.uri])), none = { find: async () => new Map(), set() {}, drawn() {} }
/** One full drawing of some items. Returns how each was drawn: 64, 128, 'full', 'initials' or 'dot'. */
function draw(C, images, list, across) {
  const out = [], g = { drawImage: (c, x, y, size) => out.push(size) }; C.begin()
  for (const n of list) { const p = C.get(images, n, across); if (n.type === 'track' && !p) out.push('dot'); else C.paint((node, ctx, r, color, text, im) => { if (ctx === g) out.push(im ? 'full' : 'initials') }, n, g, 5, 'red', 'black', p, across) }
  return out
}

test('covers: nothing is downloaded until an item is drawn, then once, and the full picture is let go', async () => {
  const { C, made, go } = world('covers.js'), all = items(500), images = addresses(all), [a] = all; let shown = 0
  C.serve(images, { ...none, known: new Set(), drawn: () => shown++ }); await go(5000); assert.equal(made.length, 0)
  assert.deepEqual(draw(C, images, [a], 40), ['initials']); draw(C, images, [a], 40); assert.equal(made.length, 1); made[0].arrive(); await settle(); await go(150); assert.equal(shown, 1); assert.equal(made[0].size, 64); assert.equal(made[0].closed, true)
  assert.deepEqual(draw(C, images, [a], 40), [64]); assert.equal(made.length, 1)
})
test('covers: zooming in brings a sharper picture while the small one keeps showing', async () => {
  const { C, made, go } = world('covers.js'), [a] = items(1), images = addresses([a]); C.serve(images, { ...none, known: new Set() }); const next = async () => { made.at(-1).arrive(); await settle(); await go(150) }
  draw(C, images, [a], 40); await next(); assert.deepEqual(draw(C, images, [a], 120), [64]); await next(); assert.deepEqual(draw(C, images, [a], 120), [128]); assert.deepEqual(draw(C, images, [a], 400), [128]); await next(); assert.deepEqual(draw(C, images, [a], 400), ['full'])
  await go(16); assert.deepEqual(draw(C, images, [a], 40), [64]); assert.equal(made.length, 3); assert.ok([...C.pics.values()][0].big); await go(6000); assert.deepEqual(draw(C, images, [a], 40), [64]); assert.equal([...C.pics.values()][0].big, null); assert.deepEqual(made.map(m => [m.size, m.closed]), [[64, true], [128, true], ['full', true]])     // still in view, but small: the full picture is no longer needed
})
test('covers: addresses are looked up in small groups, once, and remembered for next time', async () => {
  const saved = new Map(), all = items(100), song = { uri: 'spotify:track:1', type: 'track' }, asked = [], find = async l => { asked.push(l.length); return new Map(l.map((u, i) => [u, u.endsWith(':7') ? {} : u.endsWith(':8') ? { name: 'x' } : { name: 'x', imageUrl: 'https://i/' + u }])) }
  for (const want of [[48, 48, 4], [1]]) { const { C, go } = world('covers.js', saved), images = new Map(); asked.length = 0; C.serve(images, { known: new Set(), find, set: (u, x) => images.set(u, x), drawn() {} }); draw(C, images, [...all, song], 40); draw(C, images, all, 40); assert.deepEqual(asked, []); for (let i = 0; i < 5; i++) await go(130); assert.deepEqual(asked, want); assert.equal(images.size, 98); await go(4000) }     // :7 failed, so only that one is asked again; :8 has no cover
})
test('covers: a broken picture is not asked for again right away', async () => {
  const { C, made, go } = world('covers.js'), [a] = items(1), images = addresses([a]); C.serve(images, { ...none, known: new Set() }); draw(C, images, [a], 40); made[0].fail(); await settle()
  for (let i = 0; i < 50; i++) { await go(100); draw(C, images, [a], 40) } assert.equal(made.length, 1); assert.equal([...C.pics.values()][0][64], null); await go(60000); draw(C, images, [a], 40); assert.equal(made.length, 2)
})
test('covers: the smallest file that will do is fetched, and the usual one if that is missing', async () => {
  const { C, made, go } = world('covers.js'), l = items(3), tail = '0123456789abcdef01234567', images = new Map([[l[0].uri, 'https://i.scdn.co/image/ab67616d00001e02' + tail], [l[1].uri, 'https://i.scdn.co/image/ab67616100005174' + tail], [l[2].uri, 'https://mosaic.scdn.co/300/abc']]); C.serve(images, { ...none, known: new Set() })
  draw(C, images, l, 40); assert.deepEqual(made.map(m => m.url), ['https://i.scdn.co/image/ab67616d00004851' + tail, 'https://i.scdn.co/image/ab6761610000f178' + tail, 'https://mosaic.scdn.co/300/abc'])
  made[0].fail(); made[1].arrive(); made[2].arrive(); await settle(); assert.equal(made[3].url, images.get(l[0].uri)); made[3].arrive(); await settle(); await go(150); assert.deepEqual(draw(C, images, l, 40), [64, 64, 64]); draw(C, images, l, 400); assert.equal(made[4].url, images.get(l[0].uri))
})
test('covers: with more in view than there is room for, nothing goes round in circles', async () => {
  const { C, made, go } = world('covers.js'), all = items(3400), images = addresses(all); C.serve(images, { ...none, known: new Set() })
  for (let f = 0; f < 80; f++) { draw(C, images, all, 40); for (const p of made) if (p.arrive && !p.done) { p.done = true; p.arrive() } await settle(); await go(110) }
  const n = made.length, how = draw(C, images, all, 40); assert.equal(how.filter(x => x === 64).length, 3072); assert.equal(C.stats.dropped, 0); assert.ok(n < 3500, `${n} downloads`); assert.equal(C.tiers[0].sheets.length, 3)
  const some = all.slice(3300); for (let f = 0; f < 10; f++) { draw(C, images, some, 40); for (const p of made) if (p.arrive && !p.done) { p.done = true; p.arrive() } await settle(); await go(600) } assert.deepEqual([...new Set(draw(C, images, some, 40))], [64])     // move on, and they make room
})
test('covers: sheets are never written to during a drawing', async () => {
  const { C, made, go, writes } = world('covers.js'), all = items(60), images = addresses(all.slice(0, 30)); C.serve(images, { ...none, known: new Set() })
  for (let f = 0; f < 4; f++) { const before = writes.length; draw(C, images, all, 40); assert.equal(writes.length, before); for (const p of made) p.arrive(); await settle(); await go(150) } assert.ok(writes.length > 60); assert.deepEqual([...new Set(draw(C, images, all, 40))], [64])
})
test('covers: standing still keeps what is on screen; zooming out lets it go after a while', async () => {
  const { C, made, go } = world('covers.js'), all = items(20), images = addresses(all); C.serve(images, { ...none, known: new Set() }); draw(C, images, all, 40); for (const p of made) p.arrive(); await settle(); await go(150); draw(C, images, all, 40)
  for (let i = 0; i < 100; i++) { await go(3000); C.idle() } assert.deepEqual([...new Set(draw(C, images, all, 40))], [64]); await go(100); draw(C, images, [], 4); for (let i = 0; i < 10; i++) { await go(3000); C.idle() } assert.equal(C.tiers[0].sheets.length, 0); assert.equal(C.pics.size, 0)
})
test('covers: leaving the tab frees everything, a quick return keeps it, unfinished look-ups are asked again', async () => {
  const { w, C, made, go, sheets } = world('covers.js'), [x, y] = items(2), images = addresses([x]), known = new Set(), o = { ...none, known }; w.__cstLabels = new Map([['a', 1]])
  let stop = C.serve(images, o); draw(C, images, [x, y], 40); assert.ok(known.has(y.uri)); made[0].arrive(); await settle(); await go(110); stop(); assert.ok(!known.has(y.uri)); await go(5000); stop = C.serve(images, o); await go(60000); assert.deepEqual(draw(C, images, [x], 40), [64])
  draw(C, images, [x], 400); stop(); await go(31000); assert.equal(C.pics.size, 0); assert.equal(w.__cstLabels.size, 0); assert.ok(sheets.every(c => c.width === 1)); await go(1000); assert.equal(C.tiers[0].sheets.length, 0)
})
test('loop: links are sorted into the shape the library expects', () => {
  const { w } = world('loop.js'), l = [['red', 1], ['red', 1], ['blue', 2], ['red', 1.5]].map(([c, s], i) => ({ c, s, i })), g = w.__cstLoop.group(l, q => q.c, q => q.s, () => null)
  assert.deepEqual(JSON.parse(JSON.stringify(g)), { red: { 1: { null: [l[0], l[1]] }, 1.5: { null: [l[3]] } }, blue: { 2: { null: [l[2]] } } })
})
test('loop: slides while moving, draws in full on time, sleeps when still and wakes at once', async () => {
  const { w, go, frames, waiting } = world('loop.js'), L = w.__cstLoop, seen = {}, n = { canvas: { width: 100, height: 100, __zoom: { k: 1, x: 0, y: 0 }, parentElement: { addEventListener: (e, f) => { seen[e] = f } } }, needsRedraw: true, isPointerDragging: false, forceGraph: { isEngineRunning: () => false }, tweenGroup: { getAll: () => [], add: x => x } }, at = [], c = () => {}
  const g = { save() {}, restore() {}, setTransform() {}, clearRect() {}, drawImage: (_, ...a) => at.push(a) }
  L.begin(n, c); n.needsRedraw = false; assert.equal(L.slide(n, g), false); L.drawn(n)
  await go(16); n.canvas.__zoom = { k: 2, x: 10, y: -5 }; assert.equal(L.slide(n, g), true); assert.deepEqual(at[0], [10, -5, 200, 200]); assert.equal(n.needsRedraw, true); await go(60); assert.equal(L.slide(n, g), false); L.drawn(n); n.needsRedraw = false
  await go(1000); const before = frames.length; L.next(n, c, false); assert.equal(frames.length, before); assert.equal(waiting(), 1); n.needsRedraw = true; assert.equal(frames.length, before + 1); assert.equal(waiting(), 0)
  n.needsRedraw = false; L.next(n, c, false); assert.equal(waiting(), 1); seen.pointermove(); assert.equal(waiting(), 0); assert.equal(frames.length, before + 2)
})
