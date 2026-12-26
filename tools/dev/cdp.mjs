// usage: node cdp.mjs shot <png> | node cdp.mjs eval <file.js|->   (Spotify started with --remote-debugging-port=9229)
import fs from 'fs'
const [,, cmd, arg] = process.argv
const list = await (await fetch('http://127.0.0.1:9229/json')).json()
const t = list.find(x => x.type === 'page' && /xpui/.test(x.url)) ?? list[0]
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
let id = 0; const wait = new Map()
ws.onmessage = e => { const d = JSON.parse(e.data); wait.get(d.id)?.(d) }
const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
if (!process.env.QUIET) await send('Emulation.setFocusEmulationEnabled', { enabled: true })   // keeps timers at full speed while the window is covered
if (cmd === 'shot') { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(arg, Buffer.from(r.result.data, 'base64')) }
else { const src = arg === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(arg, 'utf8')
  const r = await send('Runtime.evaluate', { expression: src, awaitPromise: true, returnByValue: true, replMode: true })
  console.log(r.result.exceptionDetails ? 'ERR ' + JSON.stringify(r.result.exceptionDetails.exception?.description) : typeof r.result.result.value === 'string' ? r.result.result.value : JSON.stringify(r.result.result.value, null, 1)) }
ws.close()
