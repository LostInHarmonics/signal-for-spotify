import { h, put, button, select, note, failed, skeleton, promptBox, confirmBox, hideTip, frame } from '../app/ui.mjs'
import { createBoard } from '../app/board.mjs'
import { PANELS, LAYOUTS } from './panels.mjs'
import { SOUND_PANELS } from './soundpanels.mjs'
import { SYSTEM_PANELS } from '../app/system.mjs'

const NAMES = { listen: 'Listen', studio: 'Studio', mix: 'Mix' }
/** The workspace board: panels from everywhere, in layouts you name. */
function mount(outer) {
  const F = frame(outer, 'space', 'dna-root'), root = F.root; root.classList.add('space-root'); F.at('', 'Workspace')
  const state = window.__sig.state, space = window.__space; let board = null
  const layouts = () => ({ ...NAMES, ...state.get('space:layouts') }), current = () => { const c = state.get('space:layout:' + space.state().cur) ?? (space.state().cur in NAMES ? space.state().cur : 'listen'); return c in layouts() ? c : 'listen' }
  const pick = h('span'), add = h('span'), say = h('span.dna-gap'), body = h('div.dna-page'), bar = h('div.dna-bar1', {}, pick, add, say, button('Save as…', saveAs, { title: 'Keeps this arrangement under a new name' }), button('Reset', async () => { const c = current(); state.set('board:space:' + c, undefined); open(c) }, { title: 'Back to how this layout started' }), h('span'))
  const plugged = () => space.plugins().flatMap(p => p.panels.filter(x => x?.id && x.title && typeof x.build === 'function').map(x => ({ id: `${p.id}.${x.id}`, title: x.title, w: Math.min(12, Math.max(2, x.w ?? 4)), h: x.h, build: b => { try { return x.build(b, p.ctx) } catch (e) { p.fail(e); put(b, note(`This plugin panel failed: ${e.message}`)) } } })))
  const guard = d => ({ ...d, build: (b, o) => { try { return d.build(b, o) } catch (e) { window.__sig.note('space.' + d.id, e); put(b, failed(e, null)); return null } } })
  function open(name) {
    board?.stop(); body.replaceChildren(); state.set('space:layout:' + space.state().cur, name); const defs = [...PANELS, ...SOUND_PANELS, ...SYSTEM_PANELS.filter(p => p.id === 'cost'), ...plugged()].map(guard), key = 'board:space:' + name, start = LAYOUTS[state.get('space:from')?.[name] ?? name] ?? LAYOUTS.listen, base = start.map(x => [x].flat()[0])
    if (!state.get(key)) state.set(key, { order: base, ...Object.fromEntries(start.filter(Array.isArray)), ...Object.fromEntries(defs.filter(d => !base.includes(d.id)).map(d => [d.id, { hidden: true }])) }); else { const k = state.get(key), fresh = defs.filter(d => !k.order?.includes(d.id) && !k[d.id]); if (fresh.length) state.set(key, { ...k, ...Object.fromEntries(fresh.map(d => [d.id, { hidden: true }])) }) }
    board = createBoard(body, 'space:' + name, defs, { state, quiet: true, onhide: off => setTimeout(() => { if (board) put(add, select('Add a panel', [['', 'Add a panel…'], ...off.map(d => [d.id, d.title])], '', v => v && board.show(v))) }) }); draw()
  }
  function draw() { const l = layouts(), c = current(); put(pick, select('Layout', Object.entries(l), c, open)); put(add, select('Add a panel', [['', 'Add a panel…'], ...board.hidden().map(d => [d.id, d.title])], '', v => v && board.show(v))); put(bar.lastChild, c in NAMES ? null : button('Delete', async () => { if (!(await confirmBox(`Delete the layout “${l[c]}”?`, 'The panels themselves stay.', 'Delete'))) return; const { [c]: _, ...rest } = state.get('space:layouts') ?? {}; state.set('space:layouts', rest); state.set('board:space:' + c, undefined); open(space.state().cur) })) }
  async function saveAs() { const r = await promptBox('Save this layout', [{ label: 'Name', value: 'My layout' }], 'Save'); if (!r?.[0]?.trim()) return; const id = 'l' + Date.now().toString(36), c = current(); state.set('space:layouts', { ...state.get('space:layouts'), [id]: r[0].trim() }); state.set('space:from', { ...state.get('space:from'), [id]: state.get('space:from')?.[c] ?? c }); state.set('board:space:' + id, structuredClone(state.get('board:space:' + c))); open(id) }
  F.slot.replaceChildren(bar); root.append(body); open(current()); const again = () => open(current()); addEventListener('signal:plugins', again); addEventListener('signal:space', again)
  return () => { removeEventListener('signal:plugins', again); removeEventListener('signal:space', again); F.stop(); hideTip(); board?.stop(); board = null }
}
function Space() { const R = Spicetify.React, ref = R.useRef(null); R.useLayoutEffect(() => { let off = null, dead = false; const go = () => { if (dead) return; if (window.__sig && window.__space && window.__lab && window.__signal) { try { off = mount(ref.current) } catch (e) { window.__sig.note('space', e); put(ref.current, failed(e, () => location.reload())) } } else { put(ref.current, skeleton(6)); setTimeout(go, 300) } }; go(); return () => { dead = true; off?.() } }, []); return R.createElement('section', { className: 'sig-app', ref, 'aria-label': 'Workspace' }) }
export const render = () => Spicetify.React.createElement(Space)
