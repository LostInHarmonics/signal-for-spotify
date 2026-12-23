// Constellation physics on a background thread. Same forces and formulas as d3-force (link, charge, centre, x/y gravity, collide).
window.__cstPhys = (() => {
  function worker() {
    let N = 0, L = 0, x, y, vx, vy, fx, fy, rad, ls, lt, ld, lstr, lbias, P, kid, nxt, val, cx, cy, wid, bx, by
    const jig = () => (Math.random() - .5) * 1e-6
    function init(d) {
      ({ x, y, vx, vy, rad, ls, lt, ld } = d); N = x.length; L = ls.length; P = d.params
      const deg = new Int32Array(N); for (let i = 0; i < L; i++) { deg[ls[i]]++; deg[lt[i]]++ }
      lstr = new Float64Array(L); lbias = new Float64Array(L)
      for (let i = 0; i < L; i++) { const a = deg[ls[i]], b = deg[lt[i]]; lstr[i] = 1 / Math.min(a, b); lbias[i] = a / (a + b) }
      fx = new Float64Array(N); fy = new Float64Array(N); nxt = new Int32Array(N); alloc(4 * N + 64)
    }
    function alloc(c) { const g = (T, o, n) => { const a = new T(n); if (o) a.set(o); return a }; kid = g(Int32Array, kid?.length <= c * 4 ? kid : null, c * 4); val = new Float64Array(c); cx = new Float64Array(c); cy = new Float64Array(c); wid = g(Float64Array, wid?.length <= c ? wid : null, c); bx = g(Float64Array, bx?.length <= c ? bx : null, c); by = g(Float64Array, by?.length <= c ? by : null, c) }
    function link(alpha) {
      for (let i = 0; i < L; i++) {
        const s = ls[i], t = lt[i]; let dx = x[t] + vx[t] - x[s] - vx[s] || jig(), dy = y[t] + vy[t] - y[s] - vy[s] || jig(), l = Math.sqrt(dx * dx + dy * dy)
        l = (l - ld[i]) / l * alpha * lstr[i]; dx *= l; dy *= l; const b = lbias[i]
        vx[t] -= dx * b; vy[t] -= dy * b; vx[s] += dx * (1 - b); vy[s] += dy * (1 - b)
      }
    }
    function charge(alpha) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (let i = 0; i < N; i++) { if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i] }
      let cells = 1; kid.fill(0, 0, 4); bx[0] = x0; by[0] = y0; wid[0] = Math.max(x1 - x0, y1 - y0, 1) * 1.0001; nxt.fill(-1)
      for (let i = 0; i < N; i++) {
        const X = x[i], Y = y[i]; let c = 0
        for (let depth = 0; ; depth++) {
          const h = wid[c] / 2, r = X >= bx[c] + h ? 1 : 0, b = Y >= by[c] + h ? 1 : 0, at = c * 4 + b * 2 + r, v = kid[at]
          if (!v) { kid[at] = -(i + 1); break }
          if (v > 0) { c = v; continue }
          const j = -v - 1
          if ((x[j] === X && y[j] === Y) || depth > 48) { nxt[i] = j; kid[at] = -(i + 1); break }
          if (cells >= wid.length) alloc(wid.length * 2)
          const k = cells++; kid.fill(0, k * 4, k * 4 + 4); wid[k] = h; bx[k] = bx[c] + r * h; by[k] = by[c] + b * h
          const q = (y[j] >= by[k] + h / 2 ? 2 : 0) + (x[j] >= bx[k] + h / 2 ? 1 : 0); kid[k * 4 + q] = v; kid[at] = k; c = k
        }
      }
      const S = P.charge
      for (let c = cells - 1; c >= 0; c--) {
        let v = 0, X = 0, Y = 0
        for (let q = 0; q < 4; q++) { const k = kid[c * 4 + q]; if (k > 0) { v += val[k]; X += val[k] * cx[k]; Y += val[k] * cy[k] } else if (k < 0) for (let i = -k - 1; i >= 0; i = nxt[i]) { v++; X += x[i]; Y += y[i] } }
        val[c] = v; cx[c] = X / v; cy[c] = Y / v
      }
      const T2 = P.theta2, M = P.max, M2 = M * M, st = new Int32Array(256)
      for (let i = 0; i < N; i++) {
        const X = x[i], Y = y[i]; let ax = 0, ay = 0, n = 1; st[0] = 0
        while (n) {
          const c = st[--n], w = wid[c], ox = X < bx[c] ? bx[c] - X : X > bx[c] + w ? X - bx[c] - w : 0, oy = Y < by[c] ? by[c] - Y : Y > by[c] + w ? Y - by[c] - w : 0
          if (ox * ox + oy * oy >= M2) continue
          const dx = cx[c] - X, dy = cy[c] - Y, l = dx * dx + dy * dy
          if (w * w / T2 < l) { if (l < M2) { const f = val[c] / Math.max(l, Math.sqrt(l)); ax += dx * f; ay += dy * f } continue }
          for (let q = 0; q < 4; q++) {
            const k = kid[c * 4 + q]; if (k > 0) st[n++] = k
            else if (k < 0) for (let j = -k - 1; j >= 0; j = nxt[j]) if (j !== i) { const ex = x[j] - X || jig(), ey = y[j] - Y || jig(); let m = ex * ex + ey * ey; if (m < M2) { if (m < 1) m = Math.sqrt(m); ax += ex / m; ay += ey / m } }
          }
        }
        vx[i] += ax * S * alpha; vy[i] += ay * S * alpha
      }
    }
    function centre() { let a = 0, b = 0; for (let i = 0; i < N; i++) { a += x[i]; b += y[i] } a /= N; b /= N; for (let i = 0; i < N; i++) { x[i] -= a; y[i] -= b } }
    function collide() {
      let R = 0, x0 = Infinity, y0 = Infinity; for (let i = 0; i < N; i++) { if (rad[i] > R) R = rad[i]; x0 = Math.min(x0, x[i] + vx[i]); y0 = Math.min(y0, y[i] + vy[i]) }
      if (!(R > 0)) return
      // Most items are small, so bucket them finely and look further only from the few big ones.
      let mean = 0; for (let i = 0; i < N; i++) mean += rad[i]; const G = Math.max(mean / N * 2, 1), head = new Map()
      const key = (a, b) => a * 1048576 + b
      for (let i = 0; i < N; i++) { const k = key(Math.floor((x[i] + vx[i] - x0) / G), Math.floor((y[i] + vy[i] - y0) / G)), h = head.get(k); nxt[i] = h === undefined ? -1 : h; head.set(k, i) }
      for (let i = 0; i < N; i++) {
        const r = rad[i], X = x[i] + vx[i], Y = y[i] + vy[i], reach = Math.ceil((r + Math.min(r, R)) / G), gx = Math.floor((X - x0) / G), gy = Math.floor((Y - y0) / G)
        for (let a = gx - reach; a <= gx + reach; a++) for (let b = gy - reach; b <= gy + reach; b++) {
          if (a < 0 || b < 0) continue
          let j = head.get(key(a, b)); if (j === undefined) continue
          for (; j >= 0; j = nxt[j]) {
            const rj = rad[j]; if (j === i || rj > r || (rj === r && j < i)) continue // each pair once, from its larger item
            let dx = X - x[j] - vx[j], dy = Y - y[j] - vy[j], l = dx * dx + dy * dy; const s = r + rj
            if (l >= s * s) continue
            if (!dx) { dx = jig(); l += dx * dx } if (!dy) { dy = jig(); l += dy * dy }
            l = Math.sqrt(l); l = (s - l) / l; const w = rj * rj / (r * r + rj * rj)
            dx *= l; dy *= l; vx[i] += dx * w; vy[i] += dy * w; vx[j] -= dx * (1 - w); vy[j] -= dy * (1 - w)
          }
        }
      }
    }
    onmessage = ({ data: d }) => {
      if (d.x) init(d)
      let { alpha } = d; const t0 = performance.now(), keep = 1 - P.velocityDecay; alpha += (d.alphaTarget - alpha) * P.alphaDecay
      fx.fill(NaN); for (let i = 0; i < d.pins.length; i += 3) { fx[d.pins[i]] = d.pins[i + 1]; fy[d.pins[i]] = d.pins[i + 2] }
      link(alpha); charge(alpha); centre()
      if (P.gravity) for (let i = 0, g = P.gravity * alpha; i < N; i++) { vx[i] -= x[i] * g; vy[i] -= y[i] * g }
      collide()
      const out = new Float32Array(N * 4)
      for (let i = 0; i < N; i++) {
        if (fx[i] === fx[i]) { x[i] = fx[i]; y[i] = fy[i]; vx[i] = vy[i] = 0 } else { x[i] += vx[i] *= keep; y[i] += vy[i] *= keep }
        out[i * 4] = x[i]; out[i * 4 + 1] = y[i]; out[i * 4 + 2] = vx[i]; out[i * 4 + 3] = vy[i]
      }
      postMessage({ id: d.id, alpha, out, ms: performance.now() - t0 }, [out.buffer])
    }
  }
  let W = null, broken = false, S = null, seq = 0, reap
  const drop = () => { W?.terminate(); W = null; S = null }
  function start() {
    const url = URL.createObjectURL(new Blob([`(${worker})()`], { type: 'text/javascript' }))
    W = new Worker(url); URL.revokeObjectURL(url)
    W.onmessage = ({ data }) => { if (S && data.id === S.id) { S.result = data; S.busy = false; api.ms = data.ms } }
    W.onerror = e => { console.warn('[constellation] background physics off:', e.message); broken = true; drop() }
  }
  const pick = f => f?.()?.()
  function send(r, full) {
    const F = r.forceLayout, nodes = r.graphData.nodes, pins = []
    for (let i = 0; i < nodes.length; i++) if (nodes[i].fx != null) pins.push(i, nodes[i].fx, nodes[i].fy)
    const m = { id: S.id, alpha: F.alpha(), alphaTarget: F.alphaTarget(), pins: Float64Array.from(pins) }
    if (full) {
      const link = F.force('link'), charge = F.force('charge'), hit = F.force('collide'), links = r.graphData.links, col = k => Float64Array.from(nodes, n => n[k] || 0), dist = link.distance(), rad = hit?.radius()
      Object.assign(m, { x: col('x'), y: col('y'), vx: col('vx'), vy: col('vy'), rad: Float64Array.from(nodes, n => rad ? rad(n) : 0), ls: Int32Array.from(links, l => l.source.index), lt: Int32Array.from(links, l => l.target.index), ld: Float64Array.from(links, l => dist(l)),
        params: { charge: charge.strength()(), theta2: charge.theta() ** 2, max: charge.distanceMax(), gravity: F.force('x')?.strength()() ?? 0, velocityDecay: F.velocityDecay(), alphaDecay: F.alphaDecay() } })
    }
    S.busy = true; S.alpha = m.alpha; W.postMessage(m)
  }
  const api = {
    ms: 0,
    /** Advances the layout. Returns false when d3 should do it itself (small graphs, or no worker). */
    tick(r) {
      const nodes = r.graphData.nodes
      if (broken || r.dagMode || nodes.length < 600) return false
      try {
        if (!W) start()
        clearTimeout(reap); reap = setTimeout(drop, 15000)
        const rev = window.__cstRev || 0
        if (!S || S.nodes !== nodes || S.links !== r.graphData.links || S.rev !== rev) { S = { id: ++seq, nodes, links: r.graphData.links, rev, busy: false, result: null }; send(r, true); return true }
        if (S.result) {
          const { out, alpha } = S.result; S.result = null
          for (let i = 0; i < nodes.length; i++) { const n = nodes[i]; if (n.fx != null) { n.x = n.fx; n.y = n.fy; n.vx = n.vy = 0 } else { n.x = out[i * 4]; n.y = out[i * 4 + 1]; n.vx = out[i * 4 + 2]; n.vy = out[i * 4 + 3] } }
          if (r.forceLayout.alpha() === S.alpha) r.forceLayout.alpha(alpha) // unless something reheated it meanwhile
        }
        if (!S.busy) send(r, false)
        return true
      } catch (e) { console.warn('[constellation] background physics off:', e); broken = true; drop(); return false }
    },
    /** True while a step is being computed, so there is nothing new to draw. */
    waiting: () => !!S?.busy && !S.result,
    worker,
  }
  return api
})()
