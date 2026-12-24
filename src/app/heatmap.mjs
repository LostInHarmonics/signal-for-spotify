import { h, put, mins, num, button, segmented, load, note, row, tipText, showTip, hideTip } from './ui.mjs'
import { call } from './common.mjs'
import { step } from '../core/heat.mjs'

const SCALES = [['habit', 'Usual week'], ['years', 'All years'], ['year', 'Year'], ['month', 'Month'], ['week', 'Week'], ['day', 'Day']], UP = { day: 'week', week: 'month', month: 'year', year: 'years' }
/** One grid you can walk into: years, then a year's days, a month's hours, a week, and a day in steps of five minutes. */
export function heatPanel(body, { state, period, go }) {
  let { scale = 'habit', day = null } = state.get('heat') ?? {}; const title = h('b.dna-heat-title', { 'aria-live': 'polite' }), say = h('p.dna-note'), box = h('div'), seg = segmented('How far to look', SCALES, scale, s => open(s, day)), back = button('‹', () => open(scale, step(scale, day, -1)), { title: 'Earlier', label: 'Earlier' }), on = button('›', () => open(scale, step(scale, day, 1)), { title: 'Later', label: 'Later' }), up = button('Zoom out', () => open(UP[scale], day))
  function open(s, d) { scale = s; day = d; state.set('heat', { scale, day }); seg.set(scale); draw() }
  function draw() {
    const moves = !['habit', 'years'].includes(scale); back.hidden = on.hidden = !moves; up.hidden = !UP[scale]
    load(box, () => call('heat', { scale, day, period }), g => {
      day ??= g.last; if (moves && g.day) day = g.day; title.textContent = g.title + (g.total ? `: ${mins(g.total)}` : ''); back.disabled = moves && day <= g.first; on.disabled = moves && step(scale, day, 1) > g.last
      const W = g.cols.length, seen = Array.from(g.minutes).filter(v => v > 0).sort((a, b) => a - b), top = seen[Math.floor(0.98 * (seen.length - 1))] || 1, blank = new Set(g.blank), every = W > 14 ? 3 : W > 12 ? 2 : 1, part = g.rows.length ? g.minutes.length / W : 0
      const grid = h('div.dna-heat', { role: 'table', 'aria-label': g.title, style: { '--cols': W } }, h('div.dna-heat-row.is-head', { role: 'row' }, h('span'), g.cols.map((c, i) => h('span', { role: 'columnheader' }, i % every ? '' : c.label))),
        g.rows.map((r, y) => { const sum = Array.from(g.minutes.slice(y * W, y * W + W)).reduce((a, b) => a + b, 0), name = r.open ? h('button', { type: 'button', title: 'Zoom in', onclick: () => open(...r.open) }, r.label) : h('span', {}, r.label); return h('div.dna-heat-row', { role: 'row', 'aria-label': `${r.label}: ${mins(sum)}` }, name, g.cols.map((c, x) => { const k = y * W + x, v = g.minutes[k]; return h('i' + (blank.has(k) ? '.is-blank' : ''), { 'data-k': k, style: v > 0 ? { '--v': (Math.min(1, v / top) ** (scale === 'habit' ? 1.8 : 0.5)).toFixed(3) } : null }) })) }))
      grid.onpointermove = e => { const k = e.target.dataset?.k; if (k === undefined || blank.has(+k)) return hideTip(); const y = Math.floor(k / W), x = k % W, v = g.minutes[k]; showTip(tipText(`${g.rows[y].label}, ${g.cols[x].label}`, v > 0 ? mins(v) : 'Nothing', g.plays[k] ? `${num(g.plays[k], 0)} ${g.plays[k] === 1 ? 'song' : 'songs'} finished` : null), e.clientX, e.clientY) }; grid.onpointerleave = hideTip
      grid.onclick = e => { const k = e.target.dataset?.k; if (k === undefined || blank.has(+k)) return; const r = g.rows[Math.floor(k / W)], x = k % W, two = n => String(n).padStart(2, '0'); hideTip(); if (scale === 'years') open('month', `${r.label}-${two(x + 1)}-01`); else if (scale === 'year') open('day', `${r.open[1].slice(0, 8)}${two(x + 1)}`); else if (r.open) open(...r.open); else if (scale === 'day' && go) go('memory', { period: { kind: 'day', day } }) }
      say.textContent = `${{ habit: 'Every week of the chosen period on top of each other. ', years: 'Click a month to open it. ', year: 'Click a day to open it. ', month: 'One row a day, one square an hour. ', week: 'One row a day, one square an hour. ', day: 'One square is five minutes. Click to open this day in Memory. ' }[scale]}The strongest color is ${mins(top)} or more in one square.${g.unknown ? ` ${num(g.unknown, 0)} plays without a known length are left out.` : ''}`
      return part ? grid : note('No plays on record.')
    })
  }
  put(body, row(seg, back, on, up, title), box, say); draw(); return hideTip
}
