// node tools/dev/watch.mjs <power binary> [minutes] : notes what is on screen and what it costs, a few seconds at a time, while you simply use Spotify. Touches nothing. Ends once music has been paused for 12 s.
import { execFile } from 'node:child_process'; import { appendFileSync, writeFileSync } from 'node:fs'
const [, , power, minutes = '9', out = 'private/watch.jsonl'] = process.argv, end = Date.now() + minutes * 6e4, run = (c, a) => new Promise(r => execFile(c, a, { timeout: 15000, env: { ...process.env, QUIET: '1' } }, (e, o) => r(String(o ?? ''))))
const LOOK = `({vis:document.visibilityState,focus:document.hasFocus(),path:Spicetify.Platform.History.location.pathname.split('/')[1],lab:document.querySelector('.lab-tabs .is-on')?.innerText,video:[...document.querySelectorAll('video')].some(v=>!v.paused),paused:Spicetify.Platform.PlayerAPI._state.isPaused,worker:window.__sig?.worker().alive,heap:Math.round(performance.memory.usedJSHeapSize/1048576)})`
writeFileSync('private/look.js', LOOK)
const look = async () => { try { return JSON.parse(await run('node', ['tools/dev/cdp.mjs', 'eval', 'private/look.js'])) } catch { return null } }
let quiet = 0
while (Date.now() < end) {
  const a = await look(), t = await run(power, ['4']), b = await look(); if (!a || !b) { console.log('Spotify closed'); break }
  const rows = Object.fromEntries(t.split('\n').map(l => l.match(/^(\S.*?)\s{2,}([\d.]+) mW .*?([\d.]+)%\s+([\d.]+)\/s\s+(\d+) MB/)).filter(Boolean).map(m => [m[1], { mW: +m[2], cpu: +m[3], wake: +m[4], MB: +m[5] }]))
  if (JSON.stringify({ ...a, heap: 0 }) === JSON.stringify({ ...b, heap: 0 })) appendFileSync(out, JSON.stringify({ at: Date.now(), ...b, rows }) + '\n')
  quiet = b.paused ? quiet + 1 : 0; if (quiet >= 3) { console.log('paused, free to test'); break }
}
console.log('done')
