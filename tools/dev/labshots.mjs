// node labshots.mjs <outdir> <w>x<h> : a picture of every Lab page and a few Spotify pages at one size
import fs from 'fs'
const [,, out, size, only] = process.argv, [w, h] = size.split('x').map(Number)
const t = (await (await fetch('http://127.0.0.1:9229/json')).json()).find(x => x.type === 'page' && /xpui/.test(x.url)), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
let id = 0; const wait = new Map(); ws.onmessage = e => { const d = JSON.parse(e.data); wait.get(d.id)?.(d) }
const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })) }), run = async x => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, replMode: true })).result?.result?.value, nap = ms => new Promise(r => setTimeout(r, ms))
const shot = async n => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); fs.writeFileSync(`${out}/${n}-${size}.jpg`, Buffer.from(r.result.data, 'base64')) }
await run(`Object.defineProperty(document,'hidden',{get:()=>false,configurable:true})`); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
if (only !== 'pages') { await run(`Spicetify.Platform.History.push('/lab')`); await nap(1500); for (const p of ['Sound', 'EQ & pitch', 'Keys', 'Listening', 'Lifetime', 'Fingerprint']) { await run(`[...document.querySelectorAll('.lab-tabs button')].find(b=>b.textContent===${JSON.stringify(p)}).click()`); await nap(p === 'Keys' || p === 'Listening' ? 2200 : 800); await shot('lab-' + p.replace(/\W+/g, '')) } }
if (only !== 'lab') { const c = await run(`(()=>{const m=Spicetify.Platform.PlayerAPI._state.item.metadata;return [m.artist_uri,m.album_uri]})()`); for (const [n, p] of [['artist', '/artist/' + c[0].split(':')[2]], ['album', '/album/' + c[1].split(':')[2]], ['liked', '/collection/tracks'], ['search', '/search']]) { await run(`Spicetify.Platform.History.push(${JSON.stringify(p)})`); await nap(2300); await shot(n) } }
await send('Emulation.clearDeviceMetricsOverride'); await run('delete document.hidden'); ws.close()
