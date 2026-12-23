import { css } from './ui.mjs'

export const rgb = c => { if (c?.[0] !== '#') return [0.6, 0.6, 0.6]; const n = c.length === 4 ? [...c.slice(1)].map(x => x + x).join('') : c.slice(1); return [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255) }
const program = (g, vs, fs) => { const p = g.createProgram(); for (const [t, src] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) { const s = g.createShader(t); g.shaderSource(s, '#version 300 es\nprecision highp float;' + src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(s)); g.attachShader(p, s) } g.linkProgram(p); return p }

/**
 * Points and lines on the graphics card, names on a 2D layer above. Draws only when something changed, so a still graph costs nothing.
 * Level of detail: far out only group names show; closer in, the largest nodes on screen get names, as many as fit without overlapping.
 */
export class GraphView {
  constructor(box, { onpick, onhover } = {}) {
    Object.assign(this, { box, onpick, onhover, cam: { x: 0, y: 0, k: 1 }, nodes: [], edges: [], labels: [], focus: -1, near: null, glow: false, lineAlpha: 0.5, dirty: false, frames: 0 })
    this.canvas = document.createElement('canvas'); this.over = document.createElement('canvas'); this.canvas.className = 'dna-gl'; this.over.className = 'dna-gl is-over'; box.append(this.canvas, this.over)
    const g = this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: true, preserveDrawingBuffer: true })      // colors are multiplied by their opacity in the shaders
    if (!g) throw Error('This version of Spotify can’t use the graphics card for drawing')
    this.pts = program(g, 'uniform vec3 cam;uniform vec2 res;uniform float dpr,big;in vec2 p;in float s;in vec4 c;out vec4 col;void main(){gl_Position=vec4((p-cam.xy)*cam.z/res*vec2(2.,-2.),0.,1.);gl_PointSize=max(1.5,s*big)*dpr;col=c;}', 'uniform float glow;in vec4 col;out vec4 o;void main(){vec2 d=gl_PointCoord*2.-1.;float r=dot(d,d);if(r>1.)discard;float a=glow>.5?pow(1.-r,2.2)+smoothstep(.09,.05,r):smoothstep(1.,.82,r);a=col.a*min(1.,a);o=vec4(col.rgb*a,a);}')
    this.lin = program(g, 'uniform vec3 cam;uniform vec2 res;in vec2 p;in vec4 c;out vec4 col;void main(){gl_Position=vec4((p-cam.xy)*cam.z/res*vec2(2.,-2.),0.,1.);col=c;}', 'in vec4 col;out vec4 o;void main(){o=vec4(col.rgb*col.a,col.a);}')
    this.buf = Object.fromEntries(['p', 's', 'c', 'lp', 'lc'].map(k => [k, g.createBuffer()])); g.enable(g.BLEND)
    this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(box); this.recolor = () => { this.paint?.(); this.draw() }; addEventListener('signal:colors', this.recolor); this.input()
  }
  /** nodes: [{ x, y, size, color:[r,g,b], a, name, hidden }], edges: [[i, j, weight]]. */
  set(nodes, edges, labels = []) { this.nodes = nodes; this.bysize = null; this.edges = edges; this.labels = labels; this.near = null; this.upload(); this.draw() }
  move(x, y) { for (let i = 0; i < this.nodes.length; i++) { this.nodes[i].x = x[i]; this.nodes[i].y = y[i] } this.upload(); this.draw() }
  upload() {
    const g = this.gl, vis = this.nodes, n = vis.length, p = new Float32Array(n * 2), s = new Float32Array(n), c = new Float32Array(n * 4), hot = this.near
    vis.forEach((q, i) => { p[i * 2] = q.x; p[i * 2 + 1] = q.y; s[i] = q.hidden ? 0 : q.size; c.set([...q.color, q.hidden ? 0 : hot && !hot.has(i) ? 0.12 : q.a ?? 1], i * 4) })
    const e = this.edges.filter(([a, b]) => !vis[a].hidden && !vis[b].hidden), lp = new Float32Array(e.length * 4), lc = new Float32Array(e.length * 8), line = rgb(css('--spice-text'))
    e.forEach(([a, b, w], i) => { lp.set([vis[a].x, vis[a].y, vis[b].x, vis[b].y], i * 4); const on = hot ? (a === this.focus || b === this.focus || (this.trail?.has(a + '|' + b))) : false, al = hot ? (on ? 0.9 : 0.03) : this.lineAlpha * (0.12 + 0.5 * w), col = on ? rgb(css('--spice-button')) : line; lc.set([...col, al, ...col, al], i * 8) })
    this.count = [n, e.length * 2]
    for (const [k, d] of [['p', p], ['s', s], ['c', c], ['lp', lp], ['lc', lc]]) { g.bindBuffer(g.ARRAY_BUFFER, this.buf[k]); g.bufferData(g.ARRAY_BUFFER, d, g.DYNAMIC_DRAW) }
  }
  draw() { if (this.dirty) return; this.dirty = true; this.raf = requestAnimationFrame(() => { this.dirty = false; this.frame() }) }
  frame() {
    const { gl: g, box, cam } = this, W = box.clientWidth, H = box.clientHeight, dpr = Math.min(2, devicePixelRatio || 1)
    if (!W || !H) return
    this.frames++
    for (const c of [this.canvas, this.over]) if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
    g.viewport(0, 0, this.canvas.width, this.canvas.height); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT)
    const attr = (pr, name, buf, size) => { const l = g.getAttribLocation(pr, name); g.bindBuffer(g.ARRAY_BUFFER, this.buf[buf]); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, size, g.FLOAT, false, 0, 0) }, u = (pr, name) => g.getUniformLocation(pr, name)
    if (this.count?.[1] && this.lineAlpha > 0) { g.useProgram(this.lin); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.uniform3f(u(this.lin, 'cam'), cam.x, cam.y, cam.k); g.uniform2f(u(this.lin, 'res'), W, H); attr(this.lin, 'p', 'lp', 2); attr(this.lin, 'c', 'lc', 4); g.drawArrays(g.LINES, 0, this.count[1]) }
    g.useProgram(this.pts); g.blendFunc(g.ONE, this.glow && !document.documentElement.classList.contains('sig-light') ? g.ONE : g.ONE_MINUS_SRC_ALPHA); g.uniform3f(u(this.pts, 'cam'), cam.x, cam.y, cam.k); g.uniform2f(u(this.pts, 'res'), W, H); g.uniform1f(u(this.pts, 'dpr'), dpr); g.uniform1f(u(this.pts, 'big'), this.scale() * (this.glow ? 2.6 : 1)); g.uniform1f(u(this.pts, 'glow'), this.glow ? 1 : 0)
    attr(this.pts, 'p', 'p', 2); attr(this.pts, 's', 's', 1); attr(this.pts, 'c', 'c', 4); g.drawArrays(g.POINTS, 0, this.count?.[0] ?? 0); this.names(W, H, dpr)
  }
  scale() { return Math.min(3, Math.max(0.5, Math.sqrt(this.cam.k))) }
  toScreen(x, y) { return [(x - this.cam.x) * this.cam.k + this.box.clientWidth / 2, (y - this.cam.y) * this.cam.k + this.box.clientHeight / 2] }
  toWorld(x, y) { return [(x - this.box.clientWidth / 2) / this.cam.k + this.cam.x, (y - this.box.clientHeight / 2) / this.cam.k + this.cam.y] }
  names(W, H, dpr) {
    const g = this.over.getContext('2d'), used = [], fits = (x, y, w, h) => { for (const r of used) if (x < r[2] && x + w > r[0] && y < r[3] && y + h > r[1]) return false; used.push([x, y, x + w, y + h]); return true }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = css('--spice-main'); g.lineWidth = 3.5
    const say = (t, x, y, font, color, center) => { g.font = font; const w = g.measureText(t).width, X = center ? x - w / 2 : x; if (!fits(X - 2, y - 8, w + 4, 16)) return false; g.fillStyle = color; g.strokeText(t, X, y); g.fillText(t, X, y); return true }
    const text = css('--spice-text'), sub = css('--spice-subtext'), big = this.scale(), f = this.near
    if (f) for (const i of f) { const n = this.nodes[i], [x, y] = this.toScreen(n.x, n.y); if (n.hidden || x < 0 || y < 0 || x > W || y > H) continue; say(n.name, x + n.size * big / 2 + 4, y, `${i === this.focus ? 700 : 500} 12px system-ui`, text) }
    else {
      for (const l of this.labels) { const [x, y] = this.toScreen(l.x, l.y); if (x > 0 && y > 0 && x < W && y < H) say(l.name, x, y, `600 ${l.size ?? 13}px system-ui`, text, true) }
      let shown = 0; for (const n of this.bysize ??= this.nodes.slice().sort((a, b) => b.size - a.size)) { if (shown >= 70) break; if (n.hidden) continue; const px = n.size * big; if (px < 9 && this.nodes.length > 60) break; const [x, y] = this.toScreen(n.x, n.y); if (x < -20 || y < 0 || x > W || y > H) continue; if (say(n.name, x + px / 2 + 3, y, '500 11px system-ui', this.labels.length ? sub : text)) shown++ }
    }
  }
  /** Call after changing node sizes, so names go to the largest ones again. */
  resort() { this.bysize = null }
  fitAll(pad = 40) { const l = this.nodes.filter(n => !n.hidden); if (!l.length) return; let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const n of l) { a = Math.min(a, n.x); b = Math.min(b, n.y); c = Math.max(c, n.x); d = Math.max(d, n.y) } const W = this.box.clientWidth, H = this.box.clientHeight; this.cam = { x: (a + c) / 2, y: (b + d) / 2, k: Math.min(6, Math.max(0.02, Math.min((W - pad * 2) / (c - a || 1), (H - pad * 2) / (d - b || 1)))) }; this.draw() }
  /** Glides to a node, or jumps when motion is reduced. */
  goTo(i, k = Math.max(this.cam.k, 1.6), calm = false) { const n = this.nodes[i], a = { ...this.cam }, t0 = performance.now(); if (calm) { this.cam = { x: n.x, y: n.y, k }; return this.draw() } const go = t => { const p = Math.min(1, (t - t0) / 350), e = 1 - (1 - p) ** 3; this.cam = { x: a.x + (n.x - a.x) * e, y: a.y + (n.y - a.y) * e, k: a.k * (k / a.k) ** e }; this.draw(); if (p < 1 && !this.gone) requestAnimationFrame(go) }; requestAnimationFrame(go) }
  select(i, around) { this.focus = i; this.near = i < 0 ? null : new Set([i, ...around ?? this.edges.filter(e => e[0] === i || e[1] === i).map(e => e[0] === i ? e[1] : e[0])]); this.trail = null; this.upload(); this.draw() }
  showTrail(list) { this.focus = -1; this.near = new Set(list); this.trail = new Set(list.slice(1).flatMap((b, k) => [list[k] + '|' + b, b + '|' + list[k]])); this.upload(); this.draw() }
  at(x, y) { const big = this.scale(); let best = -1, d = 14; this.nodes.forEach((n, i) => { if (n.hidden) return; const [a, b] = this.toScreen(n.x, n.y), q = Math.hypot(a - x, b - y) - n.size * big / 2; if (q < d) { d = q; best = i } }); return best }
  input() {
    const o = this.over, pos = e => { const r = o.getBoundingClientRect(), z = r.width / o.clientWidth || 1; return [(e.clientX - r.left) / z, (e.clientY - r.top) / z] }; let drag = null
    o.tabIndex = 0; o.setAttribute('role', 'application'); o.setAttribute('aria-label', 'Graph. Arrow keys move, plus and minus zoom, 0 fits everything.')
    o.onpointerdown = e => { o.setPointerCapture(e.pointerId); drag = { p: pos(e), c: { ...this.cam }, far: false } }
    o.onpointermove = e => { const p = pos(e); if (drag) { const dx = p[0] - drag.p[0], dy = p[1] - drag.p[1]; if (Math.hypot(dx, dy) > 4) drag.far = true; if (drag.far) { this.cam.x = drag.c.x - dx / this.cam.k; this.cam.y = drag.c.y - dy / this.cam.k; this.draw() } return } const i = this.at(...p); o.style.cursor = i >= 0 ? 'pointer' : 'grab'; this.onhover?.(i, e) }
    o.onpointerup = e => { if (drag && !drag.far) this.onpick?.(this.at(...pos(e))); drag = null }; o.onpointercancel = () => { drag = null }; o.onpointerleave = e => this.onhover?.(-1, e)
    this.wheel = e => { e.preventDefault(); const p = pos(e), w = this.toWorld(...p), k = Math.min(30, Math.max(0.02, this.cam.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)))); this.cam.k = k; this.cam.x = w[0] - (p[0] - this.box.clientWidth / 2) / k; this.cam.y = w[1] - (p[1] - this.box.clientHeight / 2) / k; this.draw() }; o.addEventListener('wheel', this.wheel, { passive: false })
    o.onkeydown = e => { const s = 60 / this.cam.k, m = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (m) { this.cam.x += m[0]; this.cam.y += m[1] } else if (e.key === '+' || e.key === '=') this.cam.k *= 1.25; else if (e.key === '-') this.cam.k /= 1.25; else if (e.key === '0') return this.fitAll(); else if (e.key === 'Escape') return this.onpick?.(-1); else return; e.preventDefault(); e.stopPropagation(); this.draw() }
  }
  picture() { this.frame(); const c = document.createElement('canvas'); c.width = this.canvas.width; c.height = this.canvas.height; const g = c.getContext('2d'); g.fillStyle = css('--spice-main'); g.fillRect(0, 0, c.width, c.height); g.drawImage(this.canvas, 0, 0); g.drawImage(this.over, 0, 0); return new Promise(ok => c.toBlob(ok, 'image/png')) }
  stop() { this.gone = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); removeEventListener('signal:colors', this.recolor); this.over.removeEventListener('wheel', this.wheel); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.remove(); this.over.remove() }
}

/** A 3D surface with an orbiting camera. heights: size x size, 0 = nothing. */
export class TerrainView {
  constructor(box, { size, h, peaks }, { onpick } = {}) {
    Object.assign(this, { box, size, h, peaks, onpick, turn: 0.7, tilt: 0.85, far: 2.1, frames: 0 }); this.canvas = document.createElement('canvas'); this.over = document.createElement('canvas'); this.canvas.className = 'dna-gl'; this.over.className = 'dna-gl is-over'; box.append(this.canvas, this.over)
    const g = this.gl = this.canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true }); if (!g) throw Error('This version of Spotify can’t use the graphics card for drawing')
    this.top = Math.max(...h, 1e-6); const N = size, v = new Float32Array(N * N * 3), idx = new Uint32Array((N - 1) * (N - 1) * 6); let k = 0
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) v.set([i / (N - 1) - 0.5, (h[j * N + i] / this.top) ** 0.8 * 0.42, j / (N - 1) - 0.5], (j * N + i) * 3)
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i; idx.set([a, a + N, a + 1, a + 1, a + N, a + N + 1], k); k += 6 }
    this.n = k; this.v = v; this.prog = program(g, 'uniform mat4 m;in vec3 p;out vec3 q;void main(){q=p;gl_Position=m*vec4(p,1.);}', 'uniform vec3 lo,hi,line;in vec3 q;out vec4 o;void main(){vec3 n=normalize(cross(dFdx(q),dFdy(q)));if(n.y<0.)n=-n;float t=clamp(q.y/.42,0.,1.),l=.55+.45*max(0.,dot(n,normalize(vec3(.5,.8,.3))));float c=abs(fract(q.y*24.)-.5)/fwidth(q.y*24.);vec3 b=mix(lo,hi,pow(t,.7))*l;o=vec4(q.y>.004?mix(line,b,clamp(c+.55,0.,1.)):b,1.);}')
    this.b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, this.b); g.bufferData(g.ARRAY_BUFFER, v, g.STATIC_DRAW); this.ib = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.ib); g.bufferData(g.ELEMENT_ARRAY_BUFFER, idx, g.STATIC_DRAW); g.enable(g.DEPTH_TEST)
    this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(box); this.recolor = () => this.draw(); addEventListener('signal:colors', this.recolor)
    const o = this.over; let d = null; o.tabIndex = 0; o.setAttribute('role', 'application'); o.setAttribute('aria-label', 'Terrain. Arrow keys turn and tilt, plus and minus zoom.'); const lim = () => { this.tilt = Math.min(1.5, Math.max(0.15, this.tilt)); this.far = Math.min(4, Math.max(0.6, this.far)); this.draw() }
    o.onpointerdown = e => { o.setPointerCapture(e.pointerId); d = [e.clientX, e.clientY, this.turn, this.tilt, 0] }; o.onpointermove = e => { if (!d) return; d[4] = 1; this.turn = d[2] + (e.clientX - d[0]) * 0.006; this.tilt = d[3] + (e.clientY - d[1]) * 0.005; lim() }; o.onpointerup = e => { if (d && !d[4]) { const r = o.getBoundingClientRect(), z = r.width / o.clientWidth || 1, x = (e.clientX - r.left) / z, y = (e.clientY - r.top) / z, p = this.spots?.map(s => [Math.hypot(s[0] - x, s[1] - y), s[2]]).sort((a, b) => a[0] - b[0])[0]; if (p && p[0] < 40) this.onpick?.(p[1]) } d = null }
    this.wheel = e => { e.preventDefault(); this.far *= Math.exp(e.deltaY * 0.001); lim() }; o.addEventListener('wheel', this.wheel, { passive: false }); o.onkeydown = e => { const m = { ArrowLeft: () => this.turn -= 0.1, ArrowRight: () => this.turn += 0.1, ArrowUp: () => this.tilt += 0.08, ArrowDown: () => this.tilt -= 0.08, '+': () => this.far *= 0.9, '=': () => this.far *= 0.9, '-': () => this.far *= 1.1 }[e.key]; if (m) { e.preventDefault(); e.stopPropagation(); m(); lim() } }; this.draw()
  }
  draw() { if (this.dirty) return; this.dirty = true; this.raf = requestAnimationFrame(() => { this.dirty = false; this.frame() }) }
  frame() {
    const { gl: g, box } = this, W = box.clientWidth, H = box.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!W || !H) return; this.frames++
    for (const c of [this.canvas, this.over]) if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
    const ey = [Math.sin(this.turn) * Math.cos(this.tilt) * this.far, Math.sin(this.tilt) * this.far, Math.cos(this.turn) * Math.cos(this.tilt) * this.far], at = [0, 0.06, 0], sub = (a, b) => a.map((v, i) => v - b[i]), nrm = a => { const l = Math.hypot(...a); return a.map(v => v / l) }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], z = nrm(sub(ey, at)), x = nrm(crs([0, 1, 0], z)), y = crs(z, x), f = 1 / Math.tan(0.35), as = W / H, n = 0.05, r = 10, V = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, ey), -dot(y, ey), -dot(z, ey), 1], P = [f / as, 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0], M = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) M[i * 4 + j] += V[i * 4 + k] * P[k * 4 + j]
    const lo = rgb(css('--spice-highlight-elevated')), hi = rgb(css('--spice-button')); g.viewport(0, 0, this.canvas.width, this.canvas.height); g.clearColor(...rgb(css('--spice-card')), 1); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.useProgram(this.prog); const u = q => g.getUniformLocation(this.prog, q); g.uniformMatrix4fv(u('m'), false, M); g.uniform3f(u('lo'), ...lo); g.uniform3f(u('hi'), ...hi); g.uniform3f(u('line'), ...rgb(css('--spice-text')))
    g.bindBuffer(g.ARRAY_BUFFER, this.b); const l = g.getAttribLocation(this.prog, 'p'); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 3, g.FLOAT, false, 0, 0); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.ib); g.drawElements(g.TRIANGLES, this.n, g.UNSIGNED_INT, 0)
    const c = this.over.getContext('2d'), used = []; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); c.font = '600 12px system-ui'; c.textAlign = 'center'; c.lineWidth = 3.5; c.strokeStyle = css('--spice-main'); c.fillStyle = css('--spice-text'); this.spots = []
    for (const p of this.peaks) { const i = Math.round(p.x), j = Math.round(p.y), a = (j * this.size + i) * 3, q = [this.v[a], this.v[a + 1] + 0.02, this.v[a + 2]], w = q[0] * M[3] + q[1] * M[7] + q[2] * M[11] + M[15], X = ((q[0] * M[0] + q[1] * M[4] + q[2] * M[8] + M[12]) / w * 0.5 + 0.5) * W, Y = (0.5 - (q[0] * M[1] + q[1] * M[5] + q[2] * M[9] + M[13]) / w * 0.5) * H, t = c.measureText(p.n).width; if (w <= 0 || used.some(b => X - t / 2 < b[2] && X + t / 2 > b[0] && Y - 14 < b[3] && Y > b[1])) continue; used.push([X - t / 2, Y - 14, X + t / 2, Y]); c.strokeText(p.n, X, Y - 3); c.fillText(p.n, X, Y - 3); this.spots.push([X, Y, p]) }
  }
  picture() { return GraphView.prototype.picture.call(this) }
  stop() { cancelAnimationFrame(this.raf); this.ro.disconnect(); removeEventListener('signal:colors', this.recolor); this.over.removeEventListener('wheel', this.wheel); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); this.canvas.remove(); this.over.remove() }
}
