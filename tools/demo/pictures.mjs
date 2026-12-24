// node tools/demo/pictures.mjs [folder] [names] : the pictures in docs/images, drawn by the real pages from made-up data (data.mjs). Uses Google Chrome if it is installed, otherwise the WebKit in macOS.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { stage } from './stage.mjs'
const out = path.resolve(process.argv[2] ?? 'docs/images'), only = process.argv[3]?.split(','), s = await stage({ scale: 1.5, port: 9500 + [...(process.argv[3] ?? '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 90, 7) }); fs.mkdirSync(out, { recursive: true })
let bad = 0; const keep = async n => { const e = await s.errors(); if (e) { bad++; console.log(n, 'page errors:', e.slice(0, 400)) } const f = path.join(out, n); await s.shot(f + '.png'); execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '84', f + '.png', '--out', f + '.jpg'], { stdio: 'ignore' }); fs.rmSync(f + '.png'); console.log(n) }
const wide = { width: 1440, height: 900 }, sound = (t, o) => s.open('lab', o).then(() => s.run(`dispatchEvent(new CustomEvent('signal:lab',{detail:'${t}'})),1`))
/** name: [looks, what to do]. A picture is saved after each. */
const JOBS = {
  overview: [['light'], async o => { await s.open('dna', { ...o, page: 'dna' }); await s.until(`/listened/.test(document.querySelector(".dna-root")?.innerText??"")`); await s.nap(3500) }],
  connections: [['dark'], async o => { await s.open('dna', { ...o, page: 'explorer' }); await s.choose('constellation'); await s.nap(5500) }],
  terrain: [['dark'], async o => { await s.open('dna', { ...o, page: 'explorer' }); await s.choose('terrain'); await s.nap(3500) }],
  river: [['dark'], async o => { await s.open('dna', { ...o, page: 'explorer' }); await s.choose('river'); await s.nap(3000) }],
  'set-planner': [['light'], async o => { await s.open('dna', { ...o, page: 'dj' }); await s.nap(900); await s.click('Make the set'); await s.until(`document.querySelectorAll('.dna-set li').length>9&&/%/.test(document.querySelector('.dna-set').innerText)`); await s.nap(700) }],
  decks: [['dark'], async o => { await s.open('dj', { ...o, ...wide }); await s.until(`document.querySelectorAll('.dj-row').length>10&&/BPM/.test(document.querySelector('.dj-top').innerText)`); await s.run(`(async()=>{const E=__dj;E.power(true);document.querySelectorAll('.dj-row:not(.is-head) button')[2].click();await new Promise(r=>setTimeout(r,900));for(const i of [0,1])E.D[i].cues=[[0,'Start'],[47,'Gets louder'],[95,'New part'],[142,'Gets quieter']].map(([t,n])=>({t,n}));E.strip(0,{low:-6});E.fx(0,{echo:.35});E.D[1].entry=47;E.set({x:-0.3})})()`); await s.nap(900) }],
  'genre-map': [['dark'], async o => { await s.open('noise', o); await s.nap(700); await s.run(`document.querySelector('.en-root').classList.contains('is-heat')||[...document.querySelectorAll('button')].find(b=>b.textContent==='My listening').click()`); await s.nap(1500); for (let i = 1; i <= 4; i++) { await s.run(`(()=>{const e=document.querySelector('.en-scroll');e.scrollTo(0,${i * 1300});e.dispatchEvent(new Event('scroll'))})()`); await s.nap(500) } }],
  // songs with invented analyses, for the pages about sound
  songs: [['dark'], async o => { await s.open('dna', { ...o, page: 'sound', width: 1360, height: 900 }); await s.run(`(async()=>{const t=await __sig.call('soundTodo',{limit:420});for(let i=0;i<t.ids.length;i+=30)await Promise.all(t.ids.slice(i,i+30).map(x=>__sig.scan.song(x)));const go=(page,args)=>dispatchEvent(new CustomEvent('signal:go',{detail:{page,args}}));go('dna');await new Promise(r=>setTimeout(r,900));go('sound');await new Promise(r=>setTimeout(r,1500));go('sound',{song:(await __sig.call('djSongs',{ids:[t.ids[3]]}))[0]})})()`); await s.until(`/closest of your/.test(document.body.innerText)`, 60000); await s.nap(1500) }],
  'when-you-listen': [['light'], async o => { await s.open('dna', { ...o, page: 'dna', width: 1280, height: 560 }); await s.until(`/When you listen/.test(document.body.innerText)`); await s.run(`(async()=>{__sig.state.set('board:dna',{order:['heat','calendar']});const go=page=>dispatchEvent(new CustomEvent('signal:go',{detail:{page}}));go('data');await new Promise(r=>setTimeout(r,800));go('dna')})()`); await s.nap(2500); await s.click('Month'); await s.nap(900) }],
  habits: [['dark'], async o => { await s.open('dna', { ...o, page: 'habits' }); await s.until(`/of [0-9]+/.test(document.querySelector('.dna-root').innerText)`, 20000); await s.nap(1500) }],
  discover: [['light'], async o => { await s.open('dna', { ...o, page: 'discover' }); await s.nap(3500) }],
  // a window nobody sees is given its timers slowly, so the readings are pushed
  live: [['dark'], async o => { await sound('live', { ...o, ...wide }); await s.nap(800); for (let i = 0; i < 60; i++) { await s.run('feed(9),1'); await s.nap(70) } }],
  equalizer: [['dark'], async o => { await sound('eq', { ...o, ...wide }); await s.run(`__lab.set({enabled:true,bands:[{type:'lowshelf',freq:90,gain:5,q:.7,on:true},{type:'peak',freq:420,gain:-3,q:1.1,on:true},{type:'peak',freq:3200,gain:2.5,q:.9,on:true},{type:'highshelf',freq:10000,gain:-2,q:.7,on:true}],auto:true}),1`); await s.run(`dispatchEvent(new CustomEvent('signal:lab',{detail:'eq'})),1`); await s.nap(1500) }],
  effects: [['dark'], async o => { await sound('effects', { ...o, ...wide }); await s.nap(500); await s.run(`__lab.setStudio({on:true,stems:true,vocals:0,reverb:.42,decay:4.2,room:.75,tape:.2}),1`); await s.run(`dispatchEvent(new CustomEvent('signal:lab',{detail:'effects'})),1`); await s.nap(1500) }],
  dynamics: [['light'], async o => { await sound('dynamics', { ...o, ...wide }); await s.run(`__lab.setMaster({on:true,comp:{on:true,threshold:-22,ratio:3}}),1`); await s.run(`dispatchEvent(new CustomEvent('signal:lab',{detail:'dynamics'})),1`); await s.nap(1500) }],
  'signal-path': [['light'], async o => { await sound('path', { ...o, width: 1440, height: 640 }); await s.nap(2500) }],
  workspace: [['dark'], async o => { await s.open('space', { ...o, ...wide }); await s.nap(1500); await s.nap(3000) }]
}
try { for (const [name, [looks, go]] of Object.entries(JOBS)) for (const mode of looks) if (!only || only.includes(name)) { await go({ mode }); await keep(`${name}-${mode}`) } } catch (e) { bad++; console.log(e.stack) } finally { await s.close() }
process.exit(bad ? 1 : 0)
