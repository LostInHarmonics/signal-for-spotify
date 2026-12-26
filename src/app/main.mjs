import { unfill } from './full.mjs'
import { h, button, failed, skeleton, hideTip, note, frame } from './ui.mjs'
import { needHistory } from './common.mjs'
import { dnaPage } from './dna.mjs'
import { memoryPage } from './memory.mjs'
import { dataPage } from './data.mjs'
import { explorerPage } from './explorer.mjs'
import { genresPage } from './genres.mjs'
import { djPage } from './dj.mjs'
import { soundPage } from './sound.mjs'
import { libraryPage } from './library.mjs'
import { discoverPage } from './discover.mjs'
import { consolePage } from './console.mjs'
import { habitsPage } from './habits.mjs'

const PAGES = [['dna', 'Overview', dnaPage], ['habits', 'Habits', habitsPage], ['memory', 'Memory', memoryPage], ['explorer', 'Connections', explorerPage], ['genres', 'Genres', genresPage], ['sound', 'Songs', soundPage, true], ['discover', 'Discover', discoverPage], ['dj', 'Set planner', djPage], ['library', 'Library check', libraryPage, true], ['data', 'Listening data', dataPage, true], ['console', 'System', consolePage, true]]

function mount(outer) {
  const F = frame(outer, 'dna', 'dna-root'), root = F.root
  let page = null, status = null, gone = false
  const body = h('div.dna-page'), S = () => window.__sig?.state
  async function go(id, args) {
    const p = PAGES.find(x => x[0] === id) ?? PAGES[0]; hideTip(); if (page?.id !== p[0]) unfill()
    if (page && page.id === p[0] && args && page.show) { page.show(args); return }
    page?.stop?.(); page = null; S().set('page', p[0]); F.at(p[0], p[1]); F.slot.replaceChildren(); body.classList.remove('is-full'); body.scrollTop = 0; body.replaceChildren(skeleton(8))
    try {
      await window.__sig.prepare(); status = await window.__sig.call('status'); if (gone || S().get('page') !== p[0]) return
      body.replaceChildren(); const ctx = { state: S(), status, go, args, refreshStatus: async () => { status = await window.__sig.call('status') } }
      if (!status.plays && !p[3]) return body.append(needHistory(go))
      page = { ...p[2](body, ctx), id: p[0] }; const bar = body.firstElementChild; if (bar?.classList.contains('dna-bar1')) F.slot.replaceChildren(bar)      // a page's own controls sit beside its name
    } catch (e) { window.__sig.note('page.' + p[0], e); if (!gone) body.replaceChildren(failed(e, () => go(id, args)), h('div.dna-line', {}, h('button.dna-btn', { type: 'button', onclick: () => { for (const k of ['board:' + p[0], ...(p[0] === 'console' ? ['board:system'] : [])]) S().set(k, undefined); go(id) } }, 'Put this page’s tiles back as they came'))) }
  }
  root.append(body)
  const calm = () => { root.classList.toggle('is-calm', S()?.get('calm')); root.classList.toggle('is-compact', S()?.get('compact')) }, begin = () => { hold(); calm(); off.push(S().on('calm', calm), S().on('compact', calm)); const a = window.__dnaGo; window.__dnaGo = null; go(a?.page ?? S().get('page'), a?.args) }, off = []
  // The engine stays awake only while this tab can be seen.
  const hold = () => window.__sig?.hold(!document.hidden && !gone); document.addEventListener('visibilitychange', hold)
  const jump = e => go(e.detail.page, e.detail.args); addEventListener('signal:go', jump)
  if (window.__sig) begin(); else { body.replaceChildren(skeleton(8)); addEventListener('signal:engine', begin, { once: true }); setTimeout(() => { if (!window.__sig && !gone) body.replaceChildren(h('div.dna-start', {}, h('h2', {}, 'The music engine isn’t running'), note('The signal-core extension is missing or didn’t start. Run the installer again, then restart Spotify.'), button('Try again', () => location.reload()))) }, 12000) }
  return () => { gone = true; hold(); document.removeEventListener('visibilitychange', hold); hideTip(); page?.stop?.(); F.stop(); off.forEach(f => f()); removeEventListener('signal:go', jump); removeEventListener('signal:engine', begin) }
}
function Dna() { const R = Spicetify.React, ref = R.useRef(null); R.useLayoutEffect(() => mount(ref.current), []); return R.createElement('section', { className: 'sig-app', ref, 'aria-label': 'Music DNA' }) }
export const render = () => Spicetify.React.createElement(Dna)
