// node tools/demo/pictures.mjs [folder] : the pictures in docs/images, drawn by the real pages from made-up data (data.mjs). Needs Google Chrome.
import fs from 'node:fs'
import path from 'node:path'
import { stage } from './stage.mjs'
const out = path.resolve(process.argv[2] ?? 'docs/images'), s = await stage({ scale: 1.5, port: 9556 }); fs.mkdirSync(out, { recursive: true })
let bad = 0; const keep = async n => { const e = await s.errors(); if (e) { bad++; console.log(n, 'page errors:', e.slice(0, 400)) } await s.shot(path.join(out, n + '.png')); console.log(n) }
try {
  for (const mode of ['dark', 'light']) {
    const o = { mode }
    await s.open('dna', { ...o, page: 'dna' }); await s.until(`/Shannon entropy/.test(document.body.innerText)`); await s.nap(2500); await keep('music-dna-' + mode)
    await s.open('dna', { ...o, page: 'explorer' }); await s.choose('constellation'); await s.nap(5500); await keep('explorer-' + mode)
    if (mode === 'dark') { await s.choose('terrain'); await s.nap(3000); await keep('explorer-terrain-dark'); await s.choose('river'); await s.nap(2500); await keep('explorer-river-dark') }
    await s.open('dna', { ...o, page: 'dj' }); await s.nap(900); await s.click('Make the set'); await s.until(`document.querySelectorAll('.dna-set li').length>9&&/%/.test(document.querySelector('.dna-set').innerText)`); await s.nap(700); await keep('dj-' + mode)
    await s.open('noise', o); await s.nap(700); await s.run(`document.querySelector('.en-root').classList.contains('is-heat')||[...document.querySelectorAll('button')].find(b=>b.textContent==='My listening').click()`); await s.nap(1500); await s.run(`document.querySelector('.en-scroll').scrollTo(0,5200)`); await s.nap(900); await keep('every-noise-' + mode)
  }
  await s.open('lab', { mode: 'dark' }); await s.nap(9000); await keep('lab-sound-dark')
} catch (e) { bad++; console.log(e.stack) } finally { await s.close() }
process.exit(bad ? 1 : 0)
