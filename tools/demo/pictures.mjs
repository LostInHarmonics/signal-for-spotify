// node tools/demo/pictures.mjs [folder] : the pictures in docs/images, drawn by the real pages from made-up data (data.mjs). Uses Google Chrome if it is installed, otherwise the WebKit in macOS.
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
    await s.open('dj', { ...o, width: 1440, height: 900 }); await s.until(`document.querySelectorAll('.dj-row').length>10&&/BPM/.test(document.querySelector('.dj-top').innerText)`); await s.run(`(async()=>{const E=__dj;E.power(true);document.querySelectorAll('.dj-row:not(.is-head) button')[2].click();await new Promise(r=>setTimeout(r,900));for(const i of [0,1])E.D[i].cues=[[0,'Start'],[47,'Gets louder'],[95,'New part'],[142,'Gets quieter']].map(([t,n])=>({t,n}));E.strip(0,{low:-6});E.fx(0,{echo:.35});E.D[1].entry=47;E.set({x:-0.3})})()`); await s.nap(900); await keep('dj-decks-' + mode)
    await s.open('noise', o); await s.nap(700); await s.run(`document.querySelector('.en-root').classList.contains('is-heat')||[...document.querySelectorAll('button')].find(b=>b.textContent==='My listening').click()`); await s.nap(1500); await s.run(`document.querySelector('.en-scroll').scrollTo(0,5200)`); await s.nap(900); await keep('every-noise-' + mode)
  }
  // songs with invented analyses, for the pages about sound
  await s.open('dna', { mode: 'dark', page: 'sound', width: 1360, height: 900 }); await s.run(`(async()=>{const t=await __sig.call('soundTodo',{limit:420});for(let i=0;i<t.ids.length;i+=30)await Promise.all(t.ids.slice(i,i+30).map(x=>__sig.scan.song(x)));const go=(page,args)=>dispatchEvent(new CustomEvent('signal:go',{detail:{page,args}}));go('dna');await new Promise(r=>setTimeout(r,900));go('sound');await new Promise(r=>setTimeout(r,1500));go('sound',{song:(await __sig.call('djSongs',{ids:[t.ids[3]]}))[0]})})()`); await s.until(`/closest of your/.test(document.body.innerText)`, 60000); await s.nap(1500); await keep('acoustics-dark')
  await s.open('dna', { mode: 'light', page: 'dna', width: 1280, height: 560 }); await s.until(`/When you listen/.test(document.body.innerText)`); await s.run(`(async()=>{__sig.state.set('board:dna',{order:['heat','calendar']});const go=page=>dispatchEvent(new CustomEvent('signal:go',{detail:{page}}));go('data');await new Promise(r=>setTimeout(r,800));go('dna')})()`); await s.nap(2500); await s.click('Month'); await s.nap(900); await keep('when-you-listen')
  await s.open('lab', { mode: 'dark', width: 1360, height: 900 }); await s.click('Studio'); await s.nap(500); await s.run(`__lab.setStudio({on:true,stems:true,vocals:0,reverb:.42,decay:4.2,room:.75,tape:.2,graphic:true,bands:Array.from({length:31},(_,i)=>Math.round(8*Math.sin(i/5))/2)}),1`); await s.nap(1500); await keep('studio-dark')
  await s.open('lab', { mode: 'dark' }); await s.nap(9000); await keep('lab-sound-dark')
} catch (e) { bad++; console.log(e.stack) } finally { await s.close() }
process.exit(bad ? 1 : 0)
