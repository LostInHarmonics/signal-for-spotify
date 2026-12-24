// node tools/build.mjs [--install] : makes dist/signal-core.js (extension + worker) and dist/dna/ (the Music DNA tab). --install copies them into Spicetify.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { bundle } from './bundle.mjs'
const version = JSON.parse(fs.readFileSync('package.json')).version, dist = 'dist'
fs.mkdirSync(dist + '/dna', { recursive: true }); fs.mkdirSync(dist + '/dj', { recursive: true }); fs.mkdirSync(dist + '/space', { recursive: true })
const worker = bundle('src/worker/main.mjs').code, ext = bundle('src/ext/main.mjs', { replace: { "'__WORKER_CODE__'": JSON.stringify(worker), __VERSION__: version } })
const out = { 'signal-core.js': `// Signal ${version}: the music engine. Built from src/ by tools/build.mjs.\n;(() => {\n${ext.code}\n})()\n` }
if (fs.existsSync('src/app/main.mjs')) {
  const app = bundle('src/app/main.mjs', { replace: { __VERSION__: version } })
  out['dna/index.js'] = `// Signal ${version}: the Music DNA tab. Built from src/app by tools/build.mjs.\nconst __dna = (() => {\n${app.code}\nreturn ${app.last}\n})()\nconst render = () => __dna.render()\n`
  out['dna/style.css'] = fs.readFileSync('src/app/style.css', 'utf8')
  const icon = w => `<svg height="24" width="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round"><path d="M7 3c0 6 10 6 10 12v6M17 3c0 6-10 6-10 12v6M8.5 6h7M8.5 18h7M10 9.5h4M10 14.5h4"/></svg>`
  out['dna/manifest.json'] = JSON.stringify({ name: 'Music DNA', icon: icon(2), 'active-icon': icon(2.8), subfiles: [], subfiles_extension: [] })
}
if (fs.existsSync('src/dj/main.mjs')) {
  const app = bundle('src/dj/main.mjs', { replace: { __VERSION__: version } }), icon = w => `<svg height="24" width="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round"><circle cx="10" cy="13" r="7.5"/><circle cx="10" cy="13" r="1.5"/><path d="M20.5 3v9l-4 4"/></svg>`
  out['dj/index.js'] = `// Signal ${version}: the DJ tab. Built from src/dj by tools/build.mjs.\nconst __djtab = (() => {\n${app.code}\nreturn ${app.last}\n})()\nconst render = () => __djtab.render()\n`
  out['dj/style.css'] = fs.readFileSync('src/dj/style.css', 'utf8'); out['dj/manifest.json'] = JSON.stringify({ name: 'DJ', icon: icon(2), 'active-icon': icon(2.8), subfiles: [], subfiles_extension: [] })
}
if (fs.existsSync('src/space/main.mjs')) {
  const app = bundle('src/space/main.mjs', { replace: { __VERSION__: version } }), icon = w => `<svg height="24" width="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linejoin="round"><rect x="3" y="4" width="8" height="10" rx="2"/><rect x="14" y="4" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="8" rx="2"/><rect x="3" y="17" width="8" height="3" rx="1.5"/></svg>`
  out['space/index.js'] = `// Signal ${version}: the Workspace tab. Built from src/space by tools/build.mjs.\nconst __spacetab = (() => {\n${app.code}\nreturn ${app.last}\n})()\nconst render = () => __spacetab.render()\n`
  out['space/style.css'] = fs.readFileSync('src/app/style.css', 'utf8') + fs.readFileSync('src/space/style.css', 'utf8'); out['space/manifest.json'] = JSON.stringify({ name: 'Workspace', icon: icon(2), 'active-icon': icon(2.8), subfiles: [], subfiles_extension: [] })
}
for (const [f, text] of Object.entries(out)) { if (f.endsWith('.js')) new vm.Script(text, { filename: f }); fs.writeFileSync(path.join(dist, f), text) }
console.log(Object.entries(out).map(([f, t]) => `${f} ${(t.length / 1024).toFixed(0)} KB`).join(', '))
if (process.argv.includes('--install')) {
  const C = path.join(os.homedir(), '.config/spicetify'); for (const a of ['dna', 'dj', 'space']) fs.mkdirSync(`${C}/CustomApps/${a}`, { recursive: true })
  for (const f of Object.keys(out)) fs.copyFileSync(path.join(dist, f), f.includes('/') ? path.join(C, 'CustomApps', f) : path.join(C, 'Extensions', f)); console.log('copied into Spicetify')
}
