// Cover pictures for Constellation. Looked up and downloaded only once an item is big enough on screen to show one, then kept as small round pictures side by side on a few large canvases.
// Decoded, a full cover takes 350 KB in Spotify's page and again in its graphics process, however small it is drawn. A small one takes 16 KB.
window.__cstCovers = (() => {
  const SHEET = 2048, RETRY = 60000, LEFT = 30000, UNUSED = 20000, AT_ONCE = 128, MONTH = 30 * 864e5
  const stats = { loaded: 0, looked: 0, remembered: 0, dropped: 0 }, pics = new Map(), letters = new Map(), served = new WeakMap(), queue = []
  let open = 0, leave = 0, busy = 0, placing = 0, clock = 0, tidied = 0, stopper = new AbortController()     // clock: when the latest full drawing began

  class Tiles {
    constructor(size, upTo, max) { Object.assign(this, { size, upTo, max }); this.per = Math.floor(SHEET / size); this.reset() }
    reset() { this.sheets = []; this.free = []; this.used = new Set(); this.full = -1; this.at = 0 }
    clear() { for (const t of this.used) t.owner[this.size] = null; for (const c of this.sheets) c.width = c.height = 1; this.reset() }
    /** False while everything here is in view, so pictures never push each other out in a circle. */
    room() { return this.free.length > 0 || this.sheets.length < this.max || clock > this.full }
    take(owner) {
      if (!this.free.length && this.sheets.length < this.max) { const canvas = document.createElement('canvas'); canvas.width = canvas.height = SHEET; const g = canvas.getContext('2d'); g.imageSmoothingQuality = 'high'; this.sheets.push(canvas); for (let i = this.per ** 2 - 1; i >= 0; i--) this.free.push({ canvas, g, x: i % this.per * this.size, y: Math.floor(i / this.per) * this.size, size: this.size, tier: this, owner: null, at: 0 }) }
      let t = this.free.pop()
      if (!t) { for (const u of this.used) if (u.at < clock) { t = u; break } if (!t) { this.full = clock + 500; return null } this.used.delete(t); t.owner[this.size] = null; stats.dropped++ }     // one that wasn't in the latest drawing
      t.owner = owner; t.at = clock; this.at = performance.now(); owner[this.size] = t; this.used.add(t); return t
    }
  }
  // Widths are in real screen pixels. Anything drawn wider than the last one uses the full cover; few of those fit on a screen.
  const tiers = [new Tiles(64, 72, 3), new Tiles(128, 150, 4)], tierFor = across => tiers.find(t => across <= t.upTo)

  /** Adds pictures to the sheets, several at a time and never during a drawing: a canvas that is written to while something still reads from it gets copied whole. */
  function place() {
    placing = 0; const tell = new Set()
    for (const { owner, tier, im, paint, drawn } of queue.splice(0)) {
      owner.busy = false; if (im) busy--
      const t = open ? tier.take(owner) : null; if (t) { const { g, x, y, size } = t, r = size / 2; g.clearRect(x, y, size, size); if (im) { g.save(); g.beginPath(); g.arc(x + r, y + r, r - .5, 0, 2 * Math.PI); g.clip(); g.drawImage(im, x, y, size, size); g.restore(); stats.loaded++; tell.add(drawn) } else paint(g, x + r, y + r, r - .5) }
      im?.close()
    }
    for (const f of tell) f()
  }
  const later = job => { queue.push(job); placing ||= setTimeout(place, 100) }
  // Spotify keeps several sizes of album covers and artist pictures. The small round ones don't need the large file: 2 KB instead of 26.
  const SIZES = { ab67616d0000: { 64: '4851', 128: '1e02' }, ab6761610000: { 64: 'f178', 128: 'f178' } }, lighter = (url, size) => url.replace(/\/(ab67616d0000|ab6761610000)[0-9a-f]{4}(?=[0-9a-f]{24}$)/, (_, kind) => `/${kind}${SIZES[kind][size]}`)
  /** Shrinks while decoding and never goes through an image element: the browser keeps those decoded at full size, up to 500 MB of them, long after they are gone from the page. */
  const picture = async (url, size) => { const r = await fetch(url, { credentials: 'omit', signal: stopper.signal }); if (!r.ok) throw Error(`cover ${r.status}`); return createImageBitmap(await r.blob(), size ? { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' } : {}) }
  function load(p, url, uri, tier, drawn) {
    if (busy >= AT_ONCE || tier && !tier.room()) return
    busy++; p.busy = true; const small = tier ? lighter(url, tier.size) : url
    picture(small, tier?.size).catch(e => { if (small === url || stopper.signal.aborted) throw e; return picture(url, tier?.size) }).then(im => { if (tier && open) return later({ owner: p, tier, im, drawn }); busy--; p.busy = false; if (!open) { im.close(); return } p.big = im; p.bigAt = clock; stats.loaded++; drawn() }, () => { busy--; p.busy = false; p.bad = performance.now() || 1; if (open) memo.map?.delete(uri) })
  }

  // Addresses found once are remembered on this Mac, so they aren't looked up again every time Spotify starts.
  const memo = { map: null, ready: null, timer: 0 }, db = () => new Promise((ok, no) => { const r = indexedDB.open('constellation-covers', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  const recall = () => memo.ready ??= db().then(d => new Promise(ok => { const q = d.transaction('kv', 'readonly').objectStore('kv').get('found'); q.onsuccess = () => { d.close(); ok(q.result) }; q.onerror = () => { d.close(); ok(null) } })).catch(() => null).then(m => { memo.map = m instanceof Map ? m : new Map() })
  const keep = () => { clearTimeout(memo.timer); memo.timer = setTimeout(() => { const m = memo.map; if (m) db().then(d => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(m, 'found'); t.oncomplete = t.onerror = () => d.close() }).catch(() => {}) }, 3000) }

  function tidy(now) {
    if (now - tidied < 2000) return; tidied = now
    for (const t of tiers) if (t.sheets.length && t.at < clock && now - t.at > UNUSED) t.clear()
    for (const [url, p] of pics) { if (p.big && p.bigAt < clock && now - p.bigAt > 5000) { p.big.close(); p.big = null } if (!p.big && !p[64] && !p[128] && !p.busy && !p.bad && p.at < clock) pics.delete(url) }
  }
  function empty() { stopper.abort(); stopper = new AbortController(); clearTimeout(placing); place(); for (const t of tiers) t.clear(); for (const p of pics.values()) p.big?.close(); pics.clear(); letters.clear(); window.__cstLabels?.clear(); memo.map = memo.ready = null }

  return {
    stats, pics, tiers,
    /** A full drawing starts now. */
    begin() { const now = performance.now(); tidy(now); clock = now },
    idle() { tidy(performance.now()) },
    /** images: uri -> address. find: looks up missing addresses. Returns what to call when this graph goes away. */
    serve(images, { known, find, set, drawn }) {
      const list = []; let timer = 0, over = false; open++; clearTimeout(leave)
      const look = async () => {
        await recall(); timer = 0; if (over) return; const ask = []; let any = false
        while (list.length && ask.length < 48) { const uri = list.shift(), m = memo.map?.get(uri); if (!m || !m[0] && Date.now() - m[1] > MONTH) ask.push(uri); else if (m[0] && !images.has(uri)) { set(uri, m[0]); stats.remembered++; any = true } }
        if (list.length) timer = setTimeout(look, 120); if (any) drawn(); if (!ask.length) return
        stats.looked += ask.length; const found = await find(ask).catch(() => new Map()); any = false
        for (const uri of ask) { const x = found.get(uri), at = x?.imageUrl; if (at || x && 'name' in x) memo.map?.set(uri, [at ?? '', Date.now()]); if (over) known.delete(uri); else if (at && !images.has(uri)) { set(uri, at); any = true } }     // no name means the look-up itself failed, which says nothing about the cover
        keep(); if (any) drawn()
      }
      served.set(images, { drawn, ask(uri) { if (known.has(uri)) return; known.add(uri); list.push(uri); timer ||= setTimeout(look, 120) } })
      return () => { over = true; clearTimeout(timer); for (const uri of list) known.delete(uri); if (!--open) leave = setTimeout(() => { if (!open) empty() }, LEFT) }
    },
    /** What there is to draw for an item right now, or undefined. Asks for what is missing. across: its width on screen. */
    get(images, node, across) {
      const s = served.get(images), url = images.get(node.uri); if (!url) { if (node.type !== 'track') s?.ask(node.uri); return }
      let p = pics.get(url); if (!p) pics.set(url, p = { 64: null, 128: null, big: null, bigAt: 0, busy: false, bad: 0, at: 0 }); p.at = clock
      const tier = tierFor(across), enough = tier ? p[tier.size] || p[128] : p.big
      if (!enough && !p.busy && s && (!p.bad || clock - p.bad > RETRY)) { p.bad = 0; load(p, url, node.uri, tier, s.drawn) }
      return p[64] || p[128] || p.big ? p : undefined
    },
    /** Draws the round picture of an item: its cover, or its initials. original: Constellation's own way, used for large ones. */
    paint(original, node, g, r, color, text, p, across) {
      const tier = tierFor(across), x = node.x ?? 0, y = node.y ?? 0, from = t => { t.at = t.tier.at = clock; g.drawImage(t.canvas, t.x, t.y, t.size, t.size, x - r, y - r, r * 2, r * 2) }
      if (p) { const t = p[tier?.size] || p[128] || p[64]; if (t && (tier || !p.big)) return from(t); p.bigAt = clock; return original(node, g, r, color, text, p.big ?? undefined) }
      if (tier) { const key = `${node.monogram}|${color}|${text}`; let l = letters.get(key); if (!l) { if (letters.size > 4000) letters.clear(); letters.set(key, l = { 64: null, 128: null, busy: false }) } const t = l[tier.size]; if (t) return from(t); if (!l.busy && tier.room()) { l.busy = true; later({ owner: l, tier, paint: (c, cx, cy, cr) => original({ x: cx, y: cy, monogram: node.monogram }, c, cr, color, text) }) } }
      original(node, g, r, color, text)
    }
  }
})();
