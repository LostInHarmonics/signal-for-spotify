// node css.mjs : shows the current user.css in the running test copy without restarting it
import fs from 'fs'; import { execFileSync } from 'child_process'; import os from 'os'; import path from 'path'
const OUT = path.join(os.tmpdir(), 'signal-css.js')
const css = fs.readFileSync('spotify-signal/Signal/user.css', 'utf8'); fs.writeFileSync(OUT, `(()=>{const l=[...document.querySelectorAll('link[href*="user.css"]')];l.forEach(x=>x.disabled=true);let s=document.getElementById('sig-user')??document.head.insertBefore(Object.assign(document.createElement('style'),{id:'sig-user'}),document.getElementById('sig-colors'));s.textContent=${JSON.stringify(css)};return l.length})()`)
console.log(execFileSync('node', ['tools/dev/cdp.mjs', 'eval', OUT]).toString())
