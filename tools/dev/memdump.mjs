// node tools/dev/memdump.mjs [label] : what the memory of each Spotify process is made of, as itemized by the browser engine itself.
const v = await (await fetch('http://127.0.0.1:9229/json/version')).json(), ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
let id = 0, done; const wait = new Map(), ev = [], finished = new Promise(r => { done = r })
ws.onmessage = e => { const d = JSON.parse(e.data); if (d.method === 'Tracing.dataCollected') ev.push(...d.params.value); else if (d.method === 'Tracing.tracingComplete') done(); else { wait.get(d.id)?.(d); wait.delete(d.id) } }
const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
const s = await send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['disabled-by-default-memory-infra'], excludedCategories: ['*'], memoryDumpConfig: { triggers: [] } } }); if (s.error) { console.log('start', s.error.message); process.exit(1) }
const r = await send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' }); if (r.error) console.log('dump', r.error.message); await send('Tracing.end'); await finished
const names = {}; for (const e of ev) if (e.name === 'process_name') names[e.pid] = e.args.name
const by = {}; for (const e of ev) if (e.args?.dumps?.allocators) { const m = by[e.pid] ??= {}; for (const [k, a] of Object.entries(e.args.dumps.allocators)) { const n = parseInt(a.attrs?.size?.value ?? '0', 16); if (n) m[k] = Math.max(m[k] ?? 0, n) } }
console.log('==', process.argv[2] ?? '', new Date().toLocaleTimeString()); for (const [pid, m] of Object.entries(by)) {
  const top = {}; for (const [k, n] of Object.entries(m)) { const p = k.split('/'); if (p.length === 1) top[k] = n } for (const [k, n] of Object.entries(m)) { const p = k.split('/'); if (p.length === 2 && !(p[0] in m)) { const q = p[0] + (/0x|\d{3,}/.test(p[1]) ? '' : '/' + p[1]); top[q] = (top[q] ?? 0) + n } if (p.length >= 2 && p.length <= 3 && n > 2e7 && !/0x[0-9a-f]+$/.test(k)) top[k] = n }
  const l = Object.entries(top).sort((a, b) => b[1] - a[1]).filter(x => x[1] > 8e6).slice(0, 14); if (l.length) console.log(`${names[pid] ?? pid}: ` + l.map(([k, n]) => `${k} ${(n / 1048576).toFixed(0)}`).join(', ')) }
ws.close()
