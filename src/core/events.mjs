import { monthKey } from './time.mjs'

/** Where a play was reported. Bits, because the same play can be known from several places. */
export const SOURCE = { statsfm: 1, export: 2, account: 4, local: 8 }
export const SOURCE_NAMES = { 1: 'stats.fm', 2: 'Spotify extended history', 4: 'Spotify account data', 8: 'This Mac' }
/** noLength: the play happened but how long it lasted is unknown. byName: the song was matched by title and artist only. */
export const FLAG = { skipped: 1, shuffle: 2, offline: 4, noLength: 8, byName: 16 }
const COLS = [['end', Float64Array], ['ms', Uint32Array], ['tr', Uint32Array], ['src', Uint8Array], ['fl', Uint8Array]]

/** The listening history: parallel typed arrays sorted by when each play ended. A million plays take about 18 MB. */
export class EventTable {
  constructor(n = 0) { this.n = n; for (const [c, T] of COLS) this[c] = new T(n) }

  static from(rows) {
    const s = rows.slice().sort((a, b) => a.end - b.end || a.tr - b.tr), t = new EventTable(s.length)
    s.forEach((r, i) => { t.end[i] = r.end; t.ms[i] = r.ms ?? 0; t.tr[i] = r.tr; t.src[i] = r.src; t.fl[i] = (r.fl ?? 0) | (r.ms == null ? FLAG.noLength : 0) })
    return t
  }
  static concat(parts) {
    const t = new EventTable(parts.reduce((s, p) => s + p.n, 0))
    let at = 0
    for (const p of parts) { for (const [c] of COLS) t[c].set(p[c], at); at += p.n }
    return t
  }
  slice(a, b) { const t = new EventTable(0); t.n = b - a; for (const [c] of COLS) t[c] = this[c].slice(a, b); return t }
  row(i) { return { end: this.end[i], ms: this.fl[i] & FLAG.noLength ? null : this.ms[i], tr: this.tr[i], src: this.src[i], fl: this.fl[i] } }

  /** First position whose end time is at or after t. */
  find(t) {
    let lo = 0, hi = this.n
    while (lo < hi) { const m = (lo + hi) >> 1; this.end[m] < t ? lo = m + 1 : hi = m }
    return lo
  }
  range(from, to) { return [this.find(from), this.find(to)] }

  /** One storage record per month, so saving new plays rewrites only the months they fall in. */
  chunks(only) {
    const out = []
    for (let a = 0; a < this.n;) {
      const key = monthKey(this.end[a]), [y, m] = key.split('-').map(Number), b = this.find(Date.UTC(y, m, 1))
      if (!only || only.has(key)) { const s = this.slice(a, b), rec = { n: s.n }; for (const [c] of COLS) rec[c] = s[c]; out.push([key, rec]) }
      a = b
    }
    return out
  }
  static fromChunks(list) { return EventTable.concat(list.map(rec => Object.assign(new EventTable(0), rec))) }
}

const start = e => e.end - (e.ms ?? 30000)

/**
 * The same play, reported twice? One person cannot hear a song twice at once, so two reports of one song are the same play
 * when their time spans overlap by at least half of the shorter one.
 */
export function samePlay(a, b) {
  if (a.tr !== b.tr) return false
  const overlap = Math.min(a.end, b.end) - Math.max(start(a), start(b)), shorter = Math.min(a.ms ?? 30000, b.ms ?? 30000)
  return overlap > 0 && overlap >= shorter * 0.5
}

const REACH = 36e5          // the longest gap between the end times of one play in two sources worth checking
const RANK = { 2: 3, 1: 2, 4: 1, 8: 0 }
const best = src => Math.max(...[1, 2, 4, 8].filter(b => src & b).map(b => RANK[b]))

/**
 * Adds plays to the history. Reports of a play that another source already gave are merged into it: the sources are combined and
 * the times come from the better one (extended history, then stats.fm, then account data, then this Mac).
 * Within one source nothing is merged except exact repeats, so its own totals stay as it counted them.
 */
export function mergeEvents(table, rows) {
  const add = [], months = new Set(), changed = new Map(), report = { added: 0, merged: 0, repeated: 0 }
  const incoming = rows.slice().sort((a, b) => a.end - b.end), taken = new Set()
  for (const r of incoming) {
    let hit = -1
    for (let i = table.find(r.end - REACH); i < table.n && table.end[i] <= r.end + REACH; i++) {
      if (table.tr[i] !== r.tr || taken.has(i)) continue
      const have = table.row(i)
      if (have.src & r.src) { if ((have.end === r.end && (r.ms ?? 0) === (have.ms ?? 0)) || (have.src !== r.src && samePlay(have, r))) { hit = i; break } continue }   // the second case: already merged with another source earlier
      if (samePlay(have, r)) { hit = i; break }
    }
    if (hit < 0) {
      const last = add.at(-1)
      if (last && last.end === r.end && last.tr === r.tr && last.src === r.src && last.ms === r.ms) { report.repeated++; continue }
      add.push(r); report.added++; months.add(monthKey(r.end)); continue
    }
    const have = table.row(hit)
    taken.add(hit)
    if (have.src & r.src) { report.repeated++; continue }
    report.merged++
    const win = best(r.src) > best(have.src) ? r : have
    changed.set(hit, { end: win.end, ms: win.ms ?? have.ms ?? r.ms, tr: have.tr, src: have.src | r.src, fl: ((have.fl | (r.fl ?? 0)) & ~FLAG.noLength) })
    months.add(monthKey(have.end)); months.add(monthKey(win.end))
  }
  if (!add.length && !changed.size) return { table, months, report }
  let keep = table
  if (changed.size) {
    keep = table.slice(0, table.n)
    const moved = []
    for (const [i, e] of changed) { if (keep.end[i] !== e.end) moved.push(i); keep.end[i] = e.end; keep.ms[i] = e.ms ?? 0; keep.src[i] = e.src; keep.fl[i] = e.fl | (e.ms == null ? FLAG.noLength : 0) }
    if (moved.length) keep = sorted(keep)
  }
  return { table: add.length ? interleave(keep, EventTable.from(add)) : keep, months, report }
}

function sorted(t) {
  const order = Uint32Array.from({ length: t.n }, (_, i) => i).sort((a, b) => t.end[a] - t.end[b] || a - b), out = new EventTable(t.n)
  for (const [c] of COLS) for (let i = 0; i < t.n; i++) out[c][i] = t[c][order[i]]
  return out
}

function interleave(a, b) {
  if (!a.n || a.end[a.n - 1] <= b.end[0]) return EventTable.concat([a, b])
  const out = new EventTable(a.n + b.n)
  let i = 0, j = 0
  for (let k = 0; k < out.n; k++) {
    const from = j >= b.n || (i < a.n && a.end[i] <= b.end[j]) ? a : b, at = from === a ? i++ : j++
    for (const [c] of COLS) out[c][k] = from[c][at]
  }
  return out
}
