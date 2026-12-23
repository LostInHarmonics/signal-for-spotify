import { METRICS } from './dna.mjs'

/** Exports. All of them carry the period, the method and the gaps, so numbers never travel without their conditions. */
export const REPORT_VERSION = 1

/** Cells starting with = + - @ would run as formulas in a spreadsheet, so they get a leading apostrophe. */
export const csvCell = v => {
  if (v === null || v === undefined) return ''
  let s = String(v)
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const csv = (head, rows) => [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
export const parseCsv = text => {
  const rows = [[]]
  let cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c }
    else if (c === '"') quoted = true
    else if (c === ',') { rows.at(-1).push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; rows.at(-1).push(cell); cell = ''; rows.push([]) }
    else cell += c
  }
  if (cell || rows.at(-1).length) rows.at(-1).push(cell); else rows.pop()
  return rows
}

/** r: { period, method, stats, names, completeness } as sent to the page. */
export const reportJson = r => JSON.stringify({ kind: 'signal-dna', version: REPORT_VERSION, made: new Date().toISOString(), ...r }, null, 2)

export function reportCsv(r) {
  const rows = METRICS.map(m => { const v = r.stats.metrics[m.id]; return ['metric', m.id, m.name, v?.value ?? null, m.unit, v?.range?.[0] ?? null, v?.range?.[1] ?? null, v?.status ?? 'missing', v?.note ?? ''] })
  for (const kind of ['artists', 'songs', 'albums', 'genres']) r.top[kind].forEach((x, i) => rows.push([kind, i + 1, x.a ? `${x.n} · ${x.a}` : x.n, x.min, 'min', null, null, 'exact', x.plays ?? '']))
  return csv(['kind', 'id', 'name', 'value', 'unit', 'low', 'high', 'status', 'note'], rows)
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const show = (v, unit) => v === null || v === undefined ? 'not known' : `${Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en') : +v.toFixed(Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2)}${unit === '%' ? '%' : unit ? ' ' + unit : ''}`

/** One file, no links to anything outside it, no scripts. */
export function reportHtml(r) {
  const groups = [...new Set(METRICS.map(m => m.group))], s = r.stats, bar = (list, unit) => { const top = Math.max(...list.map(x => x.min), 1e-9); return `<table>${list.slice(0, 20).map((x, i) => `<tr><td class=n>${i + 1}<td>${esc(x.n ?? 'Unknown name')}${x.a ? ` <small>${esc(x.a)}</small>` : ''}<td class=b><i style="width:${(x.min / top * 100).toFixed(1)}%"></i><td class=n>${Math.round(x.min).toLocaleString('en')} ${unit}`).join('')}</table>` }
  return `<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Musical DNA · ${esc(r.period.label)}</title><style>
:root{color-scheme:light dark;--bg:#fbf6ef;--fg:#2b1712;--dim:#7a5f55;--line:#e6d8ca;--hot:#b8430f}@media(prefers-color-scheme:dark){:root{--bg:#140b10;--fg:#f4e8df;--dim:#b09a92;--line:#33212a;--hot:#ffb24a}}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.5 -apple-system,system-ui,sans-serif}main{max-width:980px;margin:auto;padding:28px 18px 60px}h1{font-size:26px;margin:0}h2{font-size:16px;margin:28px 0 8px}p,small,.f{color:var(--dim)}table{border-collapse:collapse;width:100%}td,th{padding:5px 10px 5px 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.b{width:30%}.b i{display:block;height:10px;margin-top:5px;background:var(--hot)}.f{font:12px ui-monospace,Menlo,monospace}</style><main>
<h1>Musical DNA</h1><p>${esc(r.period.label)} · ${Math.round(s.minutes).toLocaleString('en')} minutes · ${s.plays.toLocaleString('en')} plays · made ${new Date().toISOString().slice(0, 10)}</p>
${groups.map(g => `<h2>${esc(g)}</h2><table>${METRICS.filter(m => m.group === g).map(m => { const v = s.metrics[m.id]; return `<tr><td><b>${esc(m.name)}</b><br><small>${esc(m.explain)}${v?.note ? ' ' + esc(v.note) : ''}</small><td class=n>${esc(show(v?.value, m.unit))}${v?.range ? `<br><small>${esc(show(v.range[0], ''))} to ${esc(show(v.range[1], ''))}</small>` : ''}<td class=n><small>${v?.status === 'exact' ? '' : v?.status === 'estimate' ? 'estimate' : 'not known'}</small><td class=f>${esc(m.formula)}` }).join('')}</table>`).join('')}
<h2>Artists</h2>${bar(r.top.artists, 'min')}<h2>Songs</h2>${bar(r.top.songs, 'min')}${r.top.genres.length ? `<h2>Genres</h2>${bar(r.top.genres, 'min')}` : ''}
<h2>How this was worked out</h2><p>${esc(r.method)}</p><p>${esc(r.gaps)}</p></main></html>`
}
