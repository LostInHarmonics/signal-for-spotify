// Constellation's frame loop: sleeps when nothing moves, and while you pan or zoom slides the last picture along, drawing everything afresh about 16 times a second.
window.__cstLoop = (() => {
  const FULL = 60, CALM = 28, AWAKE = 900, snap = document.createElement('canvas'), stats = { full: 0, slid: 0, slept: 0 }
  const at = n => n.canvas.__zoom ?? { k: 1, x: 0, y: 0 }
  function wake(n, c) { if (!n.__cstTimer) return; clearTimeout(n.__cstTimer); n.__cstTimer = 0; n.animationFrameRequestId = requestAnimationFrame(c) }
  function hook(n, c) {
    n.__cstHooked = true
    let need = !!n.needsRedraw; Object.defineProperty(n, 'needsRedraw', { configurable: true, get: () => need, set: v => { need = v; if (v) wake(n, c) } })
    const box = n.canvas.parentElement ?? n.canvas, touch = () => { n.__cstSeen = performance.now(); wake(n, c) }; for (const e of ['pointermove', 'pointerdown', 'pointerup', 'wheel']) box.addEventListener(e, touch, { passive: true, capture: true })
    const add = n.tweenGroup.add.bind(n.tweenGroup); n.tweenGroup.add = (...a) => { const r = add(...a); wake(n, c); return r }     // animated zooms, such as Fit
  }
  return {
    stats,
    begin(n, c) { if (n.__cstTimer) { clearTimeout(n.__cstTimer); n.__cstTimer = 0 } if (!n.__cstHooked) hook(n, c); n.__cstFrom = performance.now() },
    /** True if this frame was handled without a full drawing. */
    slide(n, g) { const slid = this.move(n, g); if (!slid) window.__cstCovers?.begin(); return slid },
    move(n, g) {
      const L = n.__cstLast, t = at(n), W = n.canvas.width, H = n.canvas.height; if (!L || L.w !== W || L.h !== H || !W) return false
      const since = performance.now() - L.at, still = t.k === L.k && t.x === L.x && t.y === L.y
      if (still) { if (since >= CALM || n.forceGraph.isEngineRunning() || n.isPointerDragging) return false; n.needsRedraw = true; return true }     // highlights: up to 36 a second
      const q = t.k / L.k; if (since >= (q < .97 ? FULL / 2 : FULL) || q > 3) return false
      if (!L.kept) { L.kept = true; if (snap.width !== W || snap.height !== H) { snap.width = W; snap.height = H } const s = snap.getContext('2d'); s.globalCompositeOperation = 'copy'; s.drawImage(n.canvas, 0, 0) }
      const d = window.devicePixelRatio || 1; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.drawImage(snap, (t.x - L.x * q) * d, (t.y - L.y * q) * d, W * q, H * q); g.restore(); stats.slid++; n.needsRedraw = true; return true
    },
    drawn(n) { const t = at(n); stats.full++; n.__cstLast = { k: t.k, x: t.x, y: t.y, w: n.canvas.width, h: n.canvas.height, at: performance.now(), kept: false } },
    next(n, c, drew) {
      if (drew || n.needsRedraw || n.isPointerDragging || window.__cstLate || document.hidden || n.forceGraph.isEngineRunning() || n.tweenGroup.getAll().length || performance.now() - (n.__cstSeen ?? 0) < AWAKE) { n.animationFrameRequestId = requestAnimationFrame(c); return }
      if (snap.width > 1) snap.width = snap.height = 1; if (n.__cstLast) n.__cstLast.kept = false     // the spare picture is only needed while moving
      window.__cstCovers?.idle(); stats.slept++; n.animationFrameRequestId = null; n.__cstTimer = setTimeout(c, 500)     // everything that matters wakes it at once; this is only a safety net
    },
    rest(n) { clearTimeout(n.__cstTimer); n.__cstTimer = 0; if (snap.width > 1) snap.width = snap.height = 1 },
    /** Links by color, width and dash, in the shape the library expects. */
    group(list, color, width, dash) { const out = {}; let a0, b0, c0, to = null; for (const q of list) { const a = color(q), b = width(q), c = dash(q); if (!to || a !== a0 || b !== b0 || c !== c0) { to = ((out[a] ??= {})[b] ??= {})[c] ??= []; a0 = a; b0 = b; c0 = c } to.push(q) } return out }
  }
})();
