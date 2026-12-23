// loads a local script into the running test copy of Spotify: node live.mjs <file.js>
import fs from 'fs'
const t = (await (await fetch('http://127.0.0.1:9229/json')).json()).find(x => x.type === 'page' && /xpui/.test(x.url)), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
ws.onmessage = e => { const d = JSON.parse(e.data); if (d.id === 1) { console.log(JSON.stringify(d.result?.exceptionDetails?.exception?.description ?? 'loaded')); ws.close() } }
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: fs.readFileSync(process.argv[2], 'utf8') } }))
