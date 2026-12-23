// node size.mjs <outdir> <page> <w>x<h>... : emulates window sizes in the running Spotify and saves a picture of each.   Add eval=<file> to print a measurement at each size.
import fs from 'fs'
const [,, out, page, ...rest] = process.argv, sizes = rest.filter(x => /^\d+x\d+$/.test(x)), ev = rest.find(x => x.startsWith('eval='))?.slice(5)
const t = (await (await fetch('http://127.0.0.1:9229/json')).json()).find(x => x.type === 'page' && /xpui/.test(x.url)), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
let id = 0; const wait = new Map(); ws.onmessage = e => { const d = JSON.parse(e.data); wait.get(d.id)?.(d) }
const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })) }), run = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, replMode: true }); return r.result.exceptionDetails ? 'ERR ' + r.result.exceptionDetails.exception?.description : r.result.result.value }
const nap = ms => new Promise(r => setTimeout(r, ms))
await run(`Object.defineProperty(document,'hidden',{get:()=>false,configurable:true})`)
if (page !== '-') { await run(`Spicetify.Platform.History.push(${JSON.stringify(page)})`); await nap(2500) }
for (const s of sizes) { const [w, h] = s.split('x').map(Number); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await nap(1300)
  if (ev) console.log(s, JSON.stringify(await run(fs.readFileSync(ev, 'utf8'))))
  if (out !== '-') { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${out}/${page.replace(/\W+/g, '_')}-${s}.png`, Buffer.from(r.result.data, 'base64')) } }
await send('Emulation.clearDeviceMetricsOverride'); await run('delete document.hidden'); ws.close()
