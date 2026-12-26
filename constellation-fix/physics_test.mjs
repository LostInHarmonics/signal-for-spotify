// node constellation-fix/physics_test.mjs [Constellation's index.js] : compares physics.js with the d3 forces bundled inside Constellation. Runs from any folder.
// Needs a file that is not part of this project: the unmodified index.js of Constellation 1.3.0 (MIT, github.com/Prog-Jacob/spicetify-constellation).
// It is looked for in the first argument, then CONSTELLATION_BUNDLE, then where Spicetify has it installed. Exits 2, not 1, when it isn't there: nothing was compared.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(os.homedir(), '.config/spicetify/CustomApps/constellation'), given = process.argv[2] ?? process.env.CONSTELLATION_BUNDLE
const tried = given ? [path.resolve(given)] : [APP + '/index.js.original', APP + '/index.js'], file = tried.find(f => fs.existsSync(f)), skip = why => { console.log(`NOT COMPARED: ${why}\nThis test needs Constellation 1.3.0's own index.js. See "Testing against Constellation" in docs/DEVELOPING.md.`); process.exit(2) }
if (!file) skip('found none of ' + tried.map(f => f.replace(os.homedir(), '~')).join(', '))
let s = fs.readFileSync(file, 'utf8'); if (s.includes('__cstView')) skip(file.replace(os.homedir(), '~') + ' already has the fix in it; the untouched copy is needed')
const cut = s.lastIndexOf('return Mg(QS)'); if (cut < 0) skip(file.replace(os.homedir(), '~') + ' is not version 1.3.0')
s = s.slice(0, cut) + 'return {sim:Ta,charge:Ma,link:Ca,center:wa,collide:Aa,fx:Oa,fy:Ga}})();__AppExports'
const stub = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'prototype' ? {} : stub, apply: () => stub, construct: () => ({}) })
for (const k of ['window', 'document', 'Spicetify', 'localStorage', 'indexedDB']) Object.defineProperty(globalThis, k, { value: stub, configurable: true, writable: true })
const React = Object.fromEntries('forwardRef createContext memo createElement cloneElement isValidElement Fragment Children Component PureComponent useState useEffect useLayoutEffect useInsertionEffect useRef useMemo useCallback useContext useReducer useId useSyncExternalStore startTransition createRef lazy Suspense'.split(' ').map(k => [k, function () { return {} }]))
globalThis.Spicetify = new Proxy(function () {}, { get: (t, k) => k === 'React' ? React : k === 'ReactDOM' ? { createPortal() {}, flushSync() {}, render() {} } : stub })
let D; try { D = (0, eval)(s) } catch (e) { console.log(String(e), e.stack.split('\n').filter(l => /anonymous>:\d+:\d+\)/.test(l)).map(l => l.match(/:(\d+:\d+)\)$/)?.[1]).join(' ')); process.exit(1) }
globalThis.window = {}; (0, eval)(fs.readFileSync(path.join(HERE, 'physics.js'), 'utf8'))
let out; globalThis.postMessage = m => { out = m }; window.__cstPhys.worker()
let failed = false, seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
function run(N, ticks, theta, useHit) {
  const nodes = Array.from({ length: N }, () => ({ x: rnd() * 2000 - 1000, y: rnd() * 2000 - 1000, vx: 0, vy: 0, r: (rnd() < .02 ? 30 : 4) + 18 }))
  const links = Array.from({ length: N }, (_, i) => ({ source: nodes[i], target: nodes[Math.floor(rnd() ** 3 * N)] })).filter(l => l.source !== l.target)
  const A = nodes.map(n => ({ ...n })), ix = new Map(nodes.map((n, i) => [n, i]))
  const sim = D.sim(A).force('link', D.link(links.map(l => ({ source: A[ix.get(l.source)], target: A[ix.get(l.target)] }))).distance(60)).force('charge', D.charge().strength(-330).distanceMax(300).theta(theta)).force('center', D.center()).force('x', D.fx(0).strength(.05)).force('y', D.fy(0).strength(.05)).velocityDecay(.42).stop()
  if (useHit) sim.force('collide', D.collide(n => n.r))
  const col = k => Float64Array.from(nodes, n => n[k]); let t = performance.now(); for (let i = 0; i < ticks; i++) sim.tick(); const td = (performance.now() - t) / ticks
  let alpha = 1, m = { id: 1, alphaTarget: 0, pins: new Float64Array(0), x: col('x'), y: col('y'), vx: col('vx'), vy: col('vy'), rad: useHit ? col('r') : new Float64Array(N), ls: Int32Array.from(links, l => ix.get(l.source)), lt: Int32Array.from(links, l => ix.get(l.target)), ld: new Float64Array(links.length).fill(60), params: { charge: -330, theta2: theta ** 2, max: 300, gravity: .05, velocityDecay: .42, alphaDecay: sim.alphaDecay() } }
  t = performance.now(); for (let i = 0; i < ticks; i++) { onmessage({ data: { ...m, alpha } }); alpha = out.alpha; if (i === 0) m = { id: 1, alphaTarget: 0, pins: m.pins } } const tw = (performance.now() - t) / ticks
  const B = A.map((_, i) => ({ x: out.out[i * 4], y: out.out[i * 4 + 1] })); const es = A.map((a, i) => Math.hypot(a.x - B[i].x, a.y - B[i].y)).sort((a, b) => a - b), err = es.at(-1)
  const stat = P => { let R = 0, ov = 0; P.forEach(p => R += p.x * p.x + p.y * p.y); if (N <= 5000) for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) if (Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y) < (nodes[i].r + nodes[j].r) * .8) ov++; return { rms: Math.round(Math.sqrt(R / N)), overlaps: ov, finite: P.every(p => isFinite(p.x + p.y)) } }
  if (!stat(B).finite || N <= 1000 && err > 1e-3) { failed = true; console.log('FAIL the positions differ') }
  console.log(`N=${N} ticks=${ticks} theta=${theta} collide=${useHit}: medianErr=${es[N >> 1].toExponential(1)} maxErr=${err.toExponential(1)} d3 ${td.toFixed(1)}ms/tick, new ${tw.toFixed(1)}ms/tick`, JSON.stringify(stat(A)), JSON.stringify(stat(B)), 'alphaDiff', Math.abs(alpha - sim.alpha()).toExponential(1))
}
for (const t of [1, 2, 3, 4, 6]) { seed = 7; run(700, t, .001, false) }
run(4800, 80, .9, true); run(19000, 4, .9, true); console.log(failed ? 'FAILED' : 'same as d3 in every exact run'); process.exit(failed ? 1 : 0)
