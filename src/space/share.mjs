/** Layouts as a small text that can be sent to someone. It holds names of panels and their sizes and nothing else: no settings, notes, songs or history. */
export const LAYOUT_KIND = 'signal-layout', LAYOUT_VERSION = 1
const ID = /^[\w.-]{1,60}$/, size = (v, lo, hi) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : undefined
/** board: what createBoard saves; ids: every panel in the order it would come. */
export function packLayout(name, board, ids) {
  const order = Array.isArray(board?.['#order']) ? board['#order'] : Array.isArray(board?.order) ? board.order : [], all = [...order, ...ids.filter(i => !order.includes(i))]
  const panels = all.filter(i => ids.includes(i) && !board?.[i]?.hidden).map(i => { const o = board?.[i] ?? {}, w = size(o.w, 2, 12), h = size(o.h, 90, 1600); return { id: i, ...(w && { w }), ...(h && { h }), ...(o.closed && { closed: true }) } })
  return { kind: LAYOUT_KIND, version: LAYOUT_VERSION, name: String(name).slice(0, 40), panels }
}
/** Reads such a text. Only known fields and sizes in range get through. Returns { name, board, missing } or throws with a sentence for people. */
export function readLayout(text, ids) {
  let j; try { j = JSON.parse(String(text).trim()) } catch { throw Error('This isn’t a Signal layout') }
  if (j?.kind !== LAYOUT_KIND || !Array.isArray(j.panels)) throw Error('This isn’t a Signal layout'); if (!(j.version <= LAYOUT_VERSION)) throw Error('This layout was made by a newer version of Signal')
  const seen = new Set(), list = j.panels.slice(0, 100).filter(p => ID.test(p?.id ?? '') && !seen.has(p.id) && seen.add(p.id)), here = list.filter(p => ids.includes(p.id)), missing = list.filter(p => !ids.includes(p.id)).map(p => p.id); if (!here.length) throw Error('None of the panels in this layout exist here')
  const board = { '#order': here.map(p => p.id) }; for (const p of here) { const w = size(p.w, 2, 12), h = size(p.h, 90, 1600); if (w || h || p.closed === true) board[p.id] = { ...(w && { w }), ...(h && { h }), ...(p.closed === true && { closed: true }) } } for (const i of ids) if (!seen.has(i)) board[i] = { hidden: true }
  return { name: (typeof j.name === 'string' && j.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40)) || 'Shared layout', board, missing }
}
