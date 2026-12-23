// Timing for lyrics. No page and no Spotify in here, so it can be tested. install.sh puts it into signal-lyrics.js.
const EMPTY = /^[\s♪♫🎵🎶.…-]*$/u, CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/
/** How long a word takes to sing, roughly: vowel groups, or characters in scripts without them. */
export const weight = w => { if (CJK.test(w)) return [...w].filter(c => CJK.test(c)).length || 1; const s = w.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase(), v = s.match(/[aeiouyаеёиоуыэюяαεηιουω]+/gu)?.length ?? 0, quiet = /[^aeiouyl]e$/.test(s) && v > 1 ? 1 : 0; return Math.max(1, v - quiet) + (/[,.;:!?…]$/.test(w) ? 0.6 : 0) }
/** Words with the space after them, so that joining them gives the line back. */
export const split = t => { if (CJK.test(t) && !/\s/.test(t.trim())) { try { const out = []; for (const { segment: s } of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(t)) /^[\p{P}\s]+$/u.test(s) && out.length ? out[out.length - 1] += s : out.push(s); return out } catch { return [...t] } } return t.match(/\S+\s*/g) ?? [] }
/** Exact timing from Spotify's syllables: each says when it starts and how many characters it covers. */
export function exact(text, syl, end) {
  const words = split(text), marks = []; let at = 0; for (const s of syl) { const n = +(s.numChars ?? s.charsCount ?? s.chars ?? 0), t = +(s.startTimeMs ?? s.startMs); if (!Number.isFinite(t) || !(n > 0)) return null; marks.push([at, t, +(s.endTimeMs ?? s.endMs) || 0]); at += n }
  if (!marks.length || at < text.trimEnd().length * 0.8) return null
  let pos = 0; const out = words.map(w => { const from = pos, to = pos + w.trimEnd().length; pos += w.length; const m = marks.filter(x => x[0] >= from && x[0] < to), before = marks.filter(x => x[0] <= from).at(-1) ?? marks[0]; return { text: w, start: (m[0] ?? before)[1], end: m.at(-1)?.[2] || 0 } })
  out.forEach((w, i) => { const next = out[i + 1]?.start ?? end; if (!(w.end > w.start) || w.end > next) w.end = Math.max(w.start + 40, next) }); return out
}
/** Spreads the words over the line by how long they take to sing, then moves each to the nearest moment where a new sound begins. onsets: sorted ms. */
export function estimate(text, start, end, onsets = []) {
  const words = split(text), load = words.map(weight), sum = load.reduce((a, b) => a + b, 0) || 1, room = Math.max(200, end - start), take = Math.min(room, Math.max(700, sum * 340 + 200)); let run = 0
  const out = words.map((w, i) => { const s = start + run / sum * take; run += load[i]; return { text: w, start: s, end: start + run / sum * take } })
  for (let i = 1; i < out.length; i++) { const w = out[i], least = out[i - 1].start + 70, most = Math.min(end - 40, (out[i + 1]?.start ?? end) - 40), n = near(onsets, w.start); if (n != null && Math.abs(n - w.start) <= 110 && n >= least && n <= most) w.start = n; out[i - 1].end = w.start }
  return out
}
function near(a, t) { if (!a.length) return null; let lo = 0, hi = a.length - 1; while (lo < hi) { const m = lo + hi >> 1; a[m] < t ? lo = m + 1 : hi = m } return lo && t - a[lo - 1] < a[lo] - t ? a[lo - 1] : a[lo] }
/** Spotify's answer -> { synced, exact, provider, lines: [{ start, end, text, words, rest }] }. rest: a stretch without singing. */
export function parse(raw, onsets = [], total = 0) {
  const L = raw?.lyrics; if (!L?.lines?.length) return null; const synced = /_SYNCED$/.test(L.syncType) && L.syncType !== 'UNSYNCED' && L.lines.some(l => +l.startTimeMs > 0)
  const provider = L.providerDisplayName ?? L.provider ?? '', src = L.lines.map(l => ({ start: +l.startTimeMs || 0, text: String(l.words ?? '').trim(), syl: l.syllables ?? [], stop: +l.endTimeMs || 0 }))
  if (!synced) return { synced: false, exact: false, provider, lines: src.filter(l => !EMPTY.test(l.text)).map(l => ({ start: 0, end: 0, text: l.text, words: [{ text: l.text, start: 0, end: 0 }], rest: false })) }
  const lines = []; let real = 0, sung = 0; const last = total || src.at(-1).start + 6000
  if (src[0].start > 5000 && !EMPTY.test(src[0].text)) lines.push(rest(0, src[0].start))
  src.forEach((l, i) => {
    const next = src[i + 1]?.start ?? Math.max(last, l.start + 500); if (EMPTY.test(l.text)) { if (next - l.start > 3500 && i < src.length - 1) lines.push(rest(l.start, next)); return }
    const end = l.stop > l.start && l.stop <= next ? l.stop : next, e = l.syl.length ? exact(l.text, l.syl, end) : null; sung++; if (e) real++
    const words = e ?? estimate(l.text, l.start, end, onsets); lines.push({ start: l.start, end: next, text: l.text, words, rest: false }); const quiet = words.at(-1).end; if (next - quiet > 7000 && i < src.length - 1) { lines.at(-1).end = quiet + 600; lines.push(rest(quiet + 600, next)) }
  })
  return { synced: true, exact: sung > 0 && real / sung > 0.8, provider, lines }
}
const rest = (start, end) => ({ start, end, text: '', words: [], rest: true })
/** Index of the last entry that has started, or -1. */
export function at(list, t) { let lo = 0, hi = list.length - 1, r = -1; while (lo <= hi) { const m = lo + hi >> 1; if (list[m].start <= t) { r = m; lo = m + 1 } else hi = m - 1 } return r }
/** When something next changes after t. */
export function next(lines, t) { const i = at(lines, t), l = lines[i], w = l && !l.rest ? l.words.find(x => x.start > t) : null; return Math.min(w?.start ?? Infinity, lines[i + 1]?.start ?? Infinity) }
