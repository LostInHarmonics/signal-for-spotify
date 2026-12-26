export const DAY = 864e5
const pad = n => String(n).padStart(2, '0')
export const monthKey = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}` }   // storage chunks use UTC so they never move
export const dayName = n => { const d = new Date(n * DAY); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` }

/** Converts timestamps to local day numbers and hours quickly by remembering when the clock changes. Uses this computer's time zone for all of history. */
export class LocalClock {
  constructor(from, to, offsetAt = t => -new Date(t).getTimezoneOffset() * 6e4) {
    this.steps = []
    let last = null
    for (let t = from - DAY; t <= to + DAY; t += DAY) {
      const o = offsetAt(t)
      if (o === last) continue
      let lo = t - DAY, hi = t                     // find the minute the offset changed
      if (last !== null) while (hi - lo > 6e4) { const mid = (lo + hi) / 2; offsetAt(mid) === o ? hi = mid : lo = mid }
      this.steps.push([last === null ? -Infinity : Math.floor(hi / 6e4) * 6e4, o])
      last = o
    }
    if (!this.steps.length) this.steps.push([-Infinity, offsetAt(from)])
    this.at = 0
  }
  local(t) {
    const s = this.steps
    let i = this.at
    while (i + 1 < s.length && t >= s[i + 1][0]) i++
    while (i > 0 && t < s[i][0]) i--
    this.at = i
    return t + s[i][1]
  }
  day(t) { return Math.floor(this.local(t) / DAY) }
  hour(t) { return Math.floor((this.local(t) % DAY) / 36e5) }
}

/** '2024-03-09' as 'Mar 9, 2024'. */
export const sayDay = s => { const [y, m = 1, d = 1] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' }) }
/** Turns a period choice into [from, to). `now` and local calendar rules come from the caller's clock. */
export function resolvePeriod(p = { kind: 'lifetime' }, now = Date.now()) {
  const d = new Date(now), midnight = (y, m, day) => new Date(y, m, day).getTime(), today = midnight(d.getFullYear(), d.getMonth(), d.getDate()), tomorrow = midnight(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  const back = n => midnight(d.getFullYear(), d.getMonth(), d.getDate() - n + 1)
  const parse = s => { const [y, m = 1, day = 1] = s.split('-').map(Number); return [y, m - 1, day] }
  switch (p.kind) {
    case 'today': return { from: today, to: tomorrow, label: 'Today' }
    case '7d': return { from: back(7), to: tomorrow, label: 'Last 7 days' }
    case '30d': return { from: back(30), to: tomorrow, label: 'Last 30 days' }
    case '90d': return { from: back(90), to: tomorrow, label: 'Last 90 days' }
    case '365d': return { from: back(365), to: tomorrow, label: 'Last year' }
    case 'year': return { from: midnight(+p.year, 0, 1), to: midnight(+p.year + 1, 0, 1), label: String(p.year) }
    case 'month': { const [y, m] = parse(p.month); return { from: midnight(y, m, 1), to: midnight(y, m + 1, 1), label: new Date(y, m, 1).toLocaleDateString('en', { month: 'long', year: 'numeric' }) } }
    case 'day': { const [y, m, day] = parse(p.day); return { from: midnight(y, m, day), to: midnight(y, m, day + 1), label: sayDay(p.day) } }
    case 'custom': { const a = parse(p.from), b = parse(p.to); return { from: midnight(...a), to: midnight(b[0], b[1], b[2] + 1), label: `${sayDay(p.from)} to ${sayDay(p.to)}` } }
    default: return { from: -Infinity, to: Infinity, label: 'Lifetime' }
  }
}
