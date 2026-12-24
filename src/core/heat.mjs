import { DAY } from './time.mjs'
import { FLAG } from './events.mjs'

/**
 * Listening on a grid, from minutes of one day to all years. Each play is spread over the time it really covered, so an hour can never hold more than 60 minutes
 * unless two devices played at once. Scales: 'day' (hours x 5 minutes), 'week' (days x hours), 'month' (days x hours), 'year' (months x days), 'years' (years x months), 'habit' (weekdays x hours, any stretch of time).
 */
const D = n => new Date(n * DAY), two = n => String(n).padStart(2, '0'), WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const iso = n => D(n).toISOString().slice(0, 10)
const weekday = n => (D(n).getUTCDay() + 6) % 7, dayOf = s => Date.parse(s + 'T00:00:00Z') / DAY, ofMonth = (y, m) => Date.UTC(y, m, 1) / DAY
/** The first and last local day (exclusive) a scale covers around `day` (YYYY-MM-DD). */
export function reach(scale, day) { const n = dayOf(day), d = D(n), y = d.getUTCFullYear(), m = d.getUTCMonth(); return scale === 'day' ? [n, n + 1] : scale === 'week' ? [n - weekday(n), n - weekday(n) + 7] : scale === 'month' ? [ofMonth(y, m), ofMonth(y, m + 1)] : scale === 'year' ? [ofMonth(y, 0), ofMonth(y + 1, 0)] : [-Infinity, Infinity] }
/** The same scale, one step earlier or later. */
export function step(scale, day, by) { const n = dayOf(day), d = D(n), y = d.getUTCFullYear(), m = d.getUTCMonth(); return iso(scale === 'day' ? n + by : scale === 'week' ? n + 7 * by : scale === 'month' ? ofMonth(y, m + by) : ofMonth(y + by, 0)) }

export function heat({ table, clock }, scale, day, { from = -Infinity, to = Infinity } = {}) {
  const [a, b] = scale === 'habit' ? [from, to] : reach(scale, day), n = table.n, last = n ? clock.day(table.end[n - 1]) : 0, first = n ? clock.day(table.end[0]) : 0; let rows, cols, place, slot
  if (scale === 'day') { rows = Array.from({ length: 24 }, (_, h) => ({ label: `${two(h)}:00` })); cols = Array.from({ length: 12 }, (_, i) => ({ label: `:${two(i * 5)}` })); slot = 5; place = (d, min) => [Math.floor(min / 60), Math.floor(min % 60 / 5)] }
  else if (scale === 'week' || scale === 'month') { rows = Array.from({ length: b - a }, (_, i) => ({ label: scale === 'week' ? `${WEEK[i]} ${D(a + i).getUTCDate()}` : `${WEEK[weekday(a + i)].slice(0, 2)} ${D(a + i).getUTCDate()}`, open: ['day', iso(a + i)] })); slot = 60; place = (d, min) => [d - a, Math.floor(min / 60)] }
  else if (scale === 'habit') { rows = WEEK.map(label => ({ label })); slot = 60; place = (d, min) => [weekday(d), Math.floor(min / 60)] }
  else if (scale === 'year') { const y = D(a).getUTCFullYear(); rows = MONTHS.map((label, m) => ({ label, open: ['month', iso(ofMonth(y, m))] })); cols = Array.from({ length: 31 }, (_, i) => ({ label: String(i + 1) })); slot = 1440; place = d => [D(d).getUTCMonth(), D(d).getUTCDate() - 1] }
  else { const y0 = D(first).getUTCFullYear(), y1 = D(last).getUTCFullYear(); rows = Array.from({ length: y1 - y0 + 1 }, (_, i) => ({ label: String(y0 + i), open: ['year', `${y0 + i}-01-01`] })); cols = MONTHS.map(label => ({ label: label.slice(0, 3) })); slot = 1440; place = d => [D(d).getUTCFullYear() - y0, D(d).getUTCMonth()] }
  cols ??= Array.from({ length: 24 }, (_, h) => ({ label: `${two(h)}:00` }))
  const W = cols.length, minutes = new Float32Array(rows.length * W), plays = new Uint32Array(rows.length * W); let unknown = 0, total = 0
  // a little earlier than asked, for plays that run past the edge
  const lo = Number.isFinite(a) ? table.find((a - 1.6) * DAY) : 0
  for (let i = lo; i < n; i++) {
    const end = clock.local(table.end[i]) / 6e4, d = Math.floor(end / 1440); if (d > b + 1) break
    if (d >= a && d < b) { const [r, c] = place(d, end - d * 1440); plays[r * W + c]++ }
    if (table.fl[i] & FLAG.noLength) { if (d >= a && d < b) unknown++; continue }
    for (let t = end - table.ms[i] / 6e4; t < end - 1e-9;) { const dd = Math.floor(t / 1440 + 1e-12), next = Math.min(end, dd * 1440 + (Math.floor((t - dd * 1440) / slot + 1e-9) + 1) * slot); if (dd >= a && dd < b) { const [r, c] = place(dd, Math.min(1439.999, t - dd * 1440 + 1e-9)); minutes[r * W + c] += next - t; total += next - t } t = next }
  }
  // places that can't have data are blank, not zero: days that don't exist, and time before the first or after the last play
  const blank = []; if (scale === 'year') rows.forEach((_, r) => cols.forEach((_, c) => { const y = D(a).getUTCFullYear(), k = Date.UTC(y, r, c + 1) / DAY; if (D(k).getUTCMonth() !== r || k < first || k > last) blank.push(r * W + c) })); if (scale === 'years') rows.forEach((x, r) => cols.forEach((_, c) => { if (ofMonth(+x.label, c + 1) <= first || ofMonth(+x.label, c) > last) blank.push(r * W + c) })); if (scale === 'month' || scale === 'week') rows.forEach((_, r) => { if (a + r < first || a + r > last) for (let c = 0; c < W; c++) blank.push(r * W + c) })
  // how much one place could hold: for the habit view, how often that weekday came
  return { scale, day, rows, cols, minutes, plays, blank, unknown, total, title: scale === 'habit' ? 'Usual week' : scale === 'years' ? 'All years' : scale === 'year' ? String(D(a).getUTCFullYear()) : scale === 'month' ? `${MONTHS[D(a).getUTCMonth()]} ${D(a).getUTCFullYear()}` : scale === 'week' ? `${iso(a)} to ${iso(b - 1)}` : `${WEEK[weekday(a)]}, ${iso(a)}`, first: iso(first), last: iso(last) }
}
