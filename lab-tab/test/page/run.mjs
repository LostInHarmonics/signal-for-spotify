// node lab-tab/test/page/run.mjs [folder for pictures]
// Opens Lab outside Spotify, in a separate headless Chrome with an empty profile, fed with real output of the helper's code for a made-up piece of music, and clicks through it.
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import checks from './checks.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), R = path.join(HERE, '../../..'), W = HERE, OUT = process.argv[2], temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-')), nap = ms => new Promise(r => setTimeout(r, ms)), logic = fs.readFileSync(R + '/lab-tab/audio-logic.mjs', 'utf8'), names = [...logic.matchAll(/^export (?:const|function) (\w+)/gm)].map(m => m[1])
const lab = fs.readFileSync(R + '/lab-tab/signal-lab.js', 'utf8').replace('null /*AUDIO LOGIC*/', () => `(() => {\n${logic.replace(/^export /gm, '')}\nreturn { ${names.join(', ')} }\n})()`).replace('__KEY__', 'k').replace('__STATSFM__', '')
fs.mkdirSync(temp + '/src'); fs.copyFileSync(HERE + '/frames.swift', temp + '/src/main.swift'); execFileSync('swiftc', ['-O', '-o', temp + '/frames', R + '/audio-helper/dsp.swift', R + '/audio-helper/analysis.swift', temp + '/src/main.swift']); const frames = execFileSync(temp + '/frames', { maxBuffer: 1e8 })
const srv = http.createServer((q, s) => { const f = q.url.split('?')[0]; const body = f === '/signal-lab.js' ? lab : f === '/app.js' ? fs.readFileSync(R + '/lab-tab/app.js') : f === '/style.css' ? fs.readFileSync(R + '/lab-tab/style.css') : f === '/frames.json' ? frames : f === '/' ? fs.readFileSync(W + '/index.html') : null; s.writeHead(body ? 200 : 404, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.css') ? 'text/css' : f === '/' ? 'text/html' : 'application/json' }); s.end(body ?? '') }).listen(0, '127.0.0.1'); await nap(50); const port = srv.address().port
const prof = temp + '/chrome', chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=9555', '--user-data-dir=' + prof, '--no-first-run', '--mute-audio', '--disable-extensions', 'about:blank'], { stdio: 'ignore' })
let t; for (let i = 0; i < 60 && !t; i++) { await nap(150); t = await fetch('http://127.0.0.1:9555/json').then(r => r.json()).then(l => l.find(x => x.type === 'page')).catch(() => null) }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let id = 0; const w = new Map(); ws.onmessage = e => { const d = JSON.parse(e.data); w.get(d.id)?.(d) }
const send = (method, params = {}) => new Promise(r => { w.set(++id, r); ws.send(JSON.stringify({ id, method, params })) }), run = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, replMode: true }); return r.result.exceptionDetails ? 'ERR ' + r.result.exceptionDetails.exception?.description : r.result.result.value }
const go = async (qs, W = 900, H = 800) => { await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }); await send('Page.navigate', { url: `http://127.0.0.1:${port}/?${qs}` }); await nap(300); for (let i = 0; i < 40 && !(await run('!!window.unmount')); i++) await nap(100) }
const shot = async n => { if (!OUT) return; const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64')) }
let bad = 0; const ok = (n, v) => { if (v !== true) bad++; console.log(v === true ? 'PASS' : 'FAIL', n, v === true ? '' : JSON.stringify(v)) }
try { await checks({ go, run, shot, nap, ok }) } catch (e) { console.log('FAIL', e.message); bad++ } finally { console.log(bad ? bad + ' failed' : 'all passed'); ws.close(); chrome.kill(); srv.close(); await nap(300); fs.rmSync(temp, { recursive: true, force: true }); process.exit(bad ? 1 : 0) }
