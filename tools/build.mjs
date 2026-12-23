// node tools/build.mjs [--install] : makes dist/signal-core.js (extension + worker) and dist/dna/ (the Music DNA tab). --install copies them into Spicetify.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { bundle } from './bundle.mjs'
const version = JSON.parse(fs.readFileSync('package.json')).version, dist = 'dist'
fs.mkdirSync(dist + '/dna', { recursive: true })
const worker = bundle('src/worker/main.mjs').code, ext = bundle('src/ext/main.mjs', { replace: { "'__WORKER_CODE__'": JSON.stringify(worker), __VERSION__: version } })
const out = { 'signal-core.js': `// Signal ${version}: the music engine. Built from src/ by tools/build.mjs.\n;(() => {\n${ext.code}\n})()\n` }
if (fs.existsSync('src/app/main.mjs')) {
  const app = bundle('src/app/main.mjs', { replace: { __VERSION__: version } })
  out['dna/index.js'] = `// Signal ${version}: the Music DNA tab. Built from src/app by tools/build.mjs.\nconst __dna = (() => {\n${app.code}\nreturn ${app.last}\n})()\nconst render = () => __dna.render()\n`
  out['dna/style.css'] = fs.readFileSync('src/app/style.css', 'utf8')
  const icon = w => `<svg height="24" width="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round"><path d="M7 3c0 6 10 6 10 12v6M17 3c0 6-10 6-10 12v6M8.5 6h7M8.5 18h7M10 9.5h4M10 14.5h4"/></svg>`
  out['dna/manifest.json'] = JSON.stringify({ name: 'Music DNA', icon: icon(2), 'active-icon': icon(2.8), subfiles: [], subfiles_extension: [] })
}
for (const [f, text] of Object.entries(out)) { if (f.endsWith('.js')) new vm.Script(text, { filename: f }); fs.writeFileSync(path.join(dist, f), text) }
console.log(Object.entries(out).map(([f, t]) => `${f} ${(t.length / 1024).toFixed(0)} KB`).join(', '))
if (process.argv.includes('--install')) {
  const C = path.join(os.homedir(), '.config/spicetify'); fs.mkdirSync(C + '/CustomApps/dna', { recursive: true })
  for (const f of Object.keys(out)) fs.copyFileSync(path.join(dist, f), f.startsWith('dna/') ? path.join(C, 'CustomApps', f) : path.join(C, 'Extensions', f)); console.log('copied into Spicetify')
}
