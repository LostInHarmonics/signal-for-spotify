// node tools/dev/docnames.mjs : every name printed in bold in the guides that isn't written anywhere in the pages. Some are ordinary words; the rest are instructions that point at nothing.
import fs from 'node:fs'
import path from 'node:path'
const files = d => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && /\.(mjs|js|swift|sh)$/.test(f.name)).map(f => path.join(f.parentPath, f.name)), flat = s => s.toLowerCase().replaceAll('’', "'").replaceAll('…', '...')
const code = flat(['src', 'lab-tab', 'spotify-signal', 'everynoise-tab', 'audio-helper'].flatMap(files).filter(f => !/\/test\//.test(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n')), out = {}
for (const f of ['README.md', 'docs/TUTORIAL.md', 'docs/INSTALL.md', 'docs/FEATURES.md', 'docs/CONFIGURATION.md', 'docs/TROUBLESHOOTING.md', 'docs/PLUGINS.md', 'SECURITY.md']) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\*\*([^*\n]+)\*\*/g)) for (const part of m[1].split(' > ')) { const t = flat(part.trim().replace(/[.:]$/, '')).replaceAll('\\', ''); if (t.length > 1 && !code.includes(t)) (out[f] ??= new Set()).add(part.trim()) }
for (const [f, l] of Object.entries(out)) console.log(f + ':', [...l].join(' | '))
