// node schemetest.mjs <outdir> : clicks through every scheme in both modes, checks contrast on two pages, and takes a small picture of each
import fs from 'fs'
const out = process.argv[2], src = fs.readFileSync('audit.js', 'utf8'), t = (await (await fetch('http://127.0.0.1:9229/json')).json()).find(x => x.type === 'page' && /xpui/.test(x.url)), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
let id = 0; const wait = new Map(), errs = []; ws.onmessage = e => { const d = JSON.parse(e.data); wait.get(d.id)?.(d); if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description?.slice(0, 160)) }
const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })) }), run = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, replMode: true }); return r.result.exceptionDetails ? 'ERR ' + String(r.result.exceptionDetails.exception?.description).slice(0, 300) : r.result.result.value }, nap = ms => new Promise(r => setTimeout(r, ms))
await send('Runtime.enable'); errs.length = 0
await run(`Object.defineProperty(document,'hidden',{get:()=>false,configurable:true})`); await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 760, deviceScaleFactor: 1, mobile: false })
const before = await run('JSON.stringify(__colors.state())'), list = await run('__colors.list.map(p=>p.id)')
const click = k => run(`(()=>{const b=document.querySelector('#sig-custom [data-k="${k}"]');b?.click();return !!b})()`)
await run(`Spicetify.Platform.History.push('/album/'+Spicetify.Platform.PlayerAPI._state.item.metadata.album_uri.split(':')[2])`); await nap(1500); let bad = 0
for (const mode of ['Light', 'Dark']) for (const p of list) {
  await run('__layout.toggle(true),0'); const a = await click('Mode' + mode.toLowerCase()), b = await click('scheme' + p); await nap(120); const pressed = await run(`document.querySelector('#sig-custom .sig-schemes [aria-pressed=true]')?.dataset.k`)
  const panel = await run(src); await run('__layout.toggle(false),0'); await nap(250); const page = await run(src), low = [...panel.low, ...page.low].filter(x => !/Skip to main/.test(x))
  const ok = a && b && pressed === 'scheme' + p && !low.length; bad += !ok; console.log(ok ? 'ok  ' : 'LOOK', p, mode, `${page.checked + panel.checked} texts`, [...new Set(low)].slice(0, 4).join(' ; '))
  const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 75 }); fs.writeFileSync(`${out}/${mode}-${p}.jpg`, Buffer.from(s.result.data, 'base64'))
}
await run(`__colors.set({mode:JSON.parse(${JSON.stringify(before)}).mode}),__colors.set({scheme:JSON.parse(${JSON.stringify(before)}).scheme}),0`)
console.log(bad, 'to look at; errors:', errs.length, errs.slice(0, 3).join(' | ')); await send('Emulation.clearDeviceMetricsOverride'); await run('delete document.hidden'); ws.close()
