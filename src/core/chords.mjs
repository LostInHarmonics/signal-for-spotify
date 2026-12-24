import { KEYS } from './harmony.mjs'

/**
 * Chords and downbeats from Spotify's analysis: twelve note strengths for every short stretch of a song.
 * It is an estimate. It only knows major and minor chords, and dense mixes, detuned guitars and drums-only parts fool it, so every chord carries how sure it is.
 */
const TEMPLATES = (() => { const l = []; for (let minor = 0; minor < 2; minor++) for (let root = 0; root < 12; root++) { const v = Array(12).fill(0); v[root] = 1; v[(root + (minor ? 3 : 4)) % 12] = 0.85; v[(root + 7) % 12] = 0.9; const m = v.reduce((a, b) => a + b) / 12, c = v.map(x => x - m), n = Math.hypot(...c); l.push({ root, minor: !!minor, v: c.map(x => x / n) }) } return l })()
export const chordName = c => c ? KEYS[c.root] + (c.minor ? 'm' : '') : null
/** The chord's place in a key: I, ii, V … with ♭ for roots outside the scale. */
export function roman(c, key, mode) { if (!c || key == null || key < 0) return null; const N = ['I', '♭II', 'II', '♭III', 'III', 'IV', '♭V', 'V', '♭VI', 'VI', '♭VII', 'VII'], M = { 3: 'III', 8: 'VI', 10: 'VII' }, d = (c.root - key + 12) % 12, n = mode ? N[d] : M[d] ?? N[d]; return c.minor ? n.toLowerCase().replace('♭', '♭') : n }

/** What each beat holds: note strengths, timbre and loudness, averaged over the stretches it overlaps. */
export function perBeat(a) {
  const B = a?.beats ?? [], S = a?.segments ?? [], out = []; let i = 0
  for (let b = 0; b < B.length; b++) {
    const from = B[b].start, to = B[b + 1]?.start ?? from + B[b].duration, notes = Array(12).fill(0), timbre = Array(12).fill(0); let w = 0, top = -60, rise = 0; while (i > 0 && S[i].start > from) i--; while (i + 1 < S.length && S[i + 1].start <= from) i++
    for (let k = i; k < S.length && S[k].start < to; k++) { const s = S[k], o = Math.min(to, s.start + s.duration) - Math.max(from, s.start); if (o <= 0) continue; const q = o * Math.max(0.05, (s.loudness_max + 60) / 60); w += q; for (let j = 0; j < 12; j++) { notes[j] += s.pitches[j] * q; timbre[j] += s.timbre[j] * q } top = Math.max(top, s.loudness_max); if (Math.abs(s.start - from) < 0.07) rise = Math.max(rise, s.loudness_max - s.loudness_start) }
    out.push({ start: from, end: to, notes: w ? notes.map(x => x / w) : notes, timbre: w ? timbre.map(x => x / w) : timbre, loud: top, rise })
  } return out
}
const match = notes => { const m = notes.reduce((a, b) => a + b, 0) / 12, c = notes.map(x => x - m), n = Math.hypot(...c); return n < 0.25 ? null : TEMPLATES.map(t => { let s = 0; for (let i = 0; i < 12; i++) s += t.v[i] * c[i] / n; return s }) }
/**
 * The most likely run of chords (Viterbi): staying on a chord is free, changing costs something, and chords of the song's key cost a little less.
 * Returns [{ start, end, root, minor, sure }]; stretches without clear notes are left out.
 */
export function chords(a, { change = 0.8, stay = 0, beats = perBeat(a) } = {}) {
  if (beats.length < 8) return []; const key = a.track?.key, mode = a.track?.mode, home = TEMPLATES.map(t => { if (!(key >= 0)) return 0; const d = (t.root - key + 12) % 12, ok = mode ? (t.minor ? [2, 4, 9] : [0, 5, 7]) : (t.minor ? [0, 5, 7] : [3, 8, 10, 7]); return ok.includes(d) ? 0.05 : 0 })
  const N = 25, em = beats.map(b => { const m = match(b.notes); return m ? [...m.map((v, i) => v + home[i]), 0.42] : [...Array(24).fill(0), 0.9] }); let score = em[0].slice(); const from = []
  for (let b = 1; b < beats.length; b++) { let best = 0; for (let i = 1; i < N; i++) if (score[i] > score[best]) best = i; const next = [], f = []; for (let i = 0; i < N; i++) { const keep = score[i] + stay, move = score[best] - change; f.push(keep >= move ? i : best); next.push(Math.max(keep, move) + em[b][i]) } from.push(f); score = next }
  let at = score.indexOf(Math.max(...score)); const path = [at]; for (let b = from.length - 1; b >= 0; b--) path.unshift(at = from[b][at])
  const out = []; path.forEach((p, b) => { const l = out.at(-1); if (l && l.p === p) { l.end = beats[b].end; l.sum += em[b][p]; l.n++ } else out.push({ p, start: beats[b].start, end: beats[b].end, sum: em[b][p], n: 1 }) })
  return out.filter(x => x.p < 24).map(x => ({ start: x.start, end: x.end, root: TEMPLATES[x.p].root, minor: TEMPLATES[x.p].minor, beats: x.n, sure: Math.max(0, Math.min(1, x.sum / x.n)) }))
}
export function chordAt(list, t) { let lo = 0, hi = list.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (t < list[m].start) hi = m - 1; else if (t >= list[m].end) lo = m + 1; else return m } return -1 }
/** The four-chord (or so) pattern that is repeated most, as names. */
export function progression(list, { long = 4 } = {}) { const n = list.map(chordName), m = new Map(); for (let i = 0; i + long <= n.length; i++) { const w = n.slice(i, i + long); if (new Set(w).size < 2) continue; const turns = w.map((_, k) => [...w.slice(k), ...w.slice(0, k)].join(' ')), k = turns.sort()[0], o = m.get(k) ?? { n: 0, first: w }; o.n++; m.set(k, o) } const b = [...m.values()].sort((x, y) => y.n - x.n)[0]; return b && b.n >= 4 ? { chords: b.first, times: Math.round(b.n / long) } : null }

/**
 * Which beat is the "one". Chords tend to change on it, the sound changes most there, and hits are stronger. Spotify's own bars are one vote among these.
 * sure: how far the best answer is ahead, 0-1. Below about 0.15 the song gives no clear answer.
 */
export function downbeats(a, { beats = perBeat(a), size = a?.track?.time_signature } = {}) {
  const T = size >= 3 && size <= 7 ? size : 4; if (beats.length < T * 4) return null
  const list = chords(a, { beats }), changes = new Set(list.slice(1).map(c => c.start)), many = Math.min(1, changes.size / 8), bars = (a.bars ?? []).map(b => b.start), own = Array(T).fill(0), z = v => { const m = v.reduce((x, y) => x + y, 0) / v.length, s = Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length) || 1; return v.map(x => (x - m) / s) }
  const news = z(beats.map((b, i) => i ? Math.hypot(...b.timbre.map((x, j) => x - beats[i - 1].timbre[j])) : 0)), hit = z(beats.map(b => b.rise)), change = z(beats.map(b => changes.has(b.start) ? 1 : 0)); let j = 0
  beats.forEach((b, i) => { while (j + 1 < bars.length && bars[j + 1] <= b.start + 0.06) j++; if (bars.length && Math.abs(bars[j] - b.start) < 0.06) own[i % T]++ })
  const score = Array(T).fill(0), n = Array(T).fill(0); beats.forEach((_, i) => { score[i % T] += change[i] * 1.2 * many + news[i] * 0.5 + hit[i] * 0.35; n[i % T]++ }); const all = own.reduce((x, y) => x + y, 0) || 1, s = score.map((v, p) => v / n[p] + 0.35 * own[p] / all), order = s.map((v, p) => [v, p]).sort((x, y) => y[0] - x[0]), phase = order[0][1]
  return { size: T, phase, sure: Math.max(0, Math.min(1, order[0][0] - order[1][0])), agrees: bars.length ? own.indexOf(Math.max(...own)) === phase : null, bars: beats.filter((_, i) => i % T === phase).map(b => b.start) }
}
