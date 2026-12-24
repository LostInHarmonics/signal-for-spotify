import { h, button, failed, skeleton, hideTip, note } from './ui.mjs'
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

const PAGES = [['dna', 'Musical DNA', dnaPage], ['memory', 'Memory', memoryPage], ['explorer', 'Explorer', explorerPage], ['genres', 'Genres', genresPage], ['sound', 'Acoustics', soundPage], ['discover', 'Discover', discoverPage], ['dj', 'DJ', djPage], ['library', 'Library', libraryPage], ['data', 'Data', dataPage, true], ['console', 'Console', consolePage, true]]

function mount(root) {
  let page = null, status = null, gone = false
  const tabs = h('nav.dna-tabs', { 'aria-label': 'Music DNA pages' }), body = h('div.dna-page'), S = () => window.__sig?.state
  const drawTabs = id => tabs.replaceChildren(...PAGES.map(([k, name]) => h('button', { type: 'button', 'aria-current': k === id ? 'page' : null, onclick: () => go(k) }, name)))
  async function go(id, args) {
    const p = PAGES.find(x => x[0] === id) ?? PAGES[0]; hideTip()
    if (page && page.id === p[0] && args && page.show) { page.show(args); return }
    page?.stop?.(); page = null; S().set('page', p[0]); drawTabs(p[0]); body.scrollTop = 0; body.replaceChildren(skeleton(8))
    try {
      await window.__sig.prepare(); status = await window.__sig.call('status'); if (gone || S().get('page') !== p[0]) return
      body.replaceChildren(); const ctx = { state: S(), status, go, args, refreshStatus: async () => { status = await window.__sig.call('status') } }
      if (!status.plays && !p[3]) return body.append(needHistory(go))
      page = { ...p[2](body, ctx), id: p[0] }
    } catch (e) { window.__sig.note('page.' + p[0], e); if (!gone) body.replaceChildren(failed(e, () => go(id, args))) }
  }
  root.replaceChildren(tabs, body)
  const main = root.closest('.Root__main-view') ?? root.parentElement, size = () => { root.style.height = `calc(${main.clientHeight}px / var(--sig-text, 1))` }, ro = new ResizeObserver(size); ro.observe(main); size()
  const calm = () => { root.classList.toggle('is-calm', S()?.get('calm')); root.classList.toggle('is-compact', S()?.get('compact')) }, begin = () => { hold(); calm(); off.push(S().on('calm', calm), S().on('compact', calm)); const a = window.__dnaGo; window.__dnaGo = null; go(a?.page ?? S().get('page'), a?.args) }, off = []
  // The engine stays awake only while this tab can be seen.
  const hold = () => window.__sig?.hold(!document.hidden && !gone); document.addEventListener('visibilitychange', hold)
  const jump = e => go(e.detail.page, e.detail.args); addEventListener('signal:go', jump)
  if (window.__sig) begin(); else { body.replaceChildren(skeleton(8)); addEventListener('signal:engine', begin, { once: true }); setTimeout(() => { if (!window.__sig && !gone) body.replaceChildren(h('div.dna-start', {}, h('h2', {}, 'The music engine isn’t running'), note('The signal-core extension is missing or didn’t start. Run the installer again, then restart Spotify.'), button('Try again', () => location.reload()))) }, 12000) }
  return () => { gone = true; hold(); document.removeEventListener('visibilitychange', hold); hideTip(); page?.stop?.(); ro.disconnect(); off.forEach(f => f()); removeEventListener('signal:go', jump); removeEventListener('signal:engine', begin) }
}
function Dna() { const R = Spicetify.React, ref = R.useRef(null); R.useLayoutEffect(() => mount(ref.current), []); return R.createElement('section', { className: 'dna-root', ref, 'aria-label': 'Music DNA' }) }
export const render = () => Spicetify.React.createElement(Dna)
