import { rng } from './rng.mjs'
import { shortestPath } from './graph.mjs'

export const KEYS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const mod = (a, n) => ((a % n) + n) % n
export const keyName = (key, mode) => key == null || key < 0 ? null : `${KEYS[key]} ${mode ? 'major' : 'minor'}`

/** Pitch class 0-11 (C = 0) and mode (1 major, 0 minor) to the Camelot wheel: C major = 8B, A minor = 8A. */
export function camelot(key, mode) {
  if (key == null || key < 0 || key > 11) return null
  const n = mod((mode ? key : key + 3) * 7 + 7, 12) + 1
  return { n, major: !!mode, code: n + (mode ? 'B' : 'A') }
}
export function fromCamelot(code) {
  const m = /^(\d{1,2})([AB])$/i.exec(code?.trim() ?? '')
  if (!m || +m[1] < 1 || +m[1] > 12) return null
  const major = m[2].toUpperCase() === 'B', k = mod((+m[1] - 8) * 7, 12)
  return { key: major ? k : mod(k - 3, 12), mode: major ? 1 : 0 }
}
export const transpose = (key, semitones) => mod(key + semitones, 12)
/** Playing faster raises the pitch unless pitch is held: 12 log2(rate). */
export const rateToSemitones = rate => 12 * Math.log2(rate)
export const semitonesToRate = s => 2 ** (s / 12)

/** How well two keys sit together, with the reason. */
export function keyMatch(a, b) {
  const x = camelot(a?.key, a?.mode), y = camelot(b?.key, b?.mode)
  if (!x || !y) return null
  const step = mod(y.n - x.n + 6, 12) - 6, d = Math.abs(step), same = x.major === y.major, is = (score, why) => ({ score, why: `${x.code} → ${y.code}: ${why}` })
  if (d === 0) return same ? is(1, 'same key') : is(0.92, 'relative major or minor')
  if (d === 1) return same ? is(0.9, step > 0 ? 'one step up the wheel' : 'one step down the wheel') : is(0.65, 'diagonal step, usually fine')
  if (d === 2 && same) return is(0.5, step > 0 ? 'two steps up, an energy lift' : 'two steps down')
  if (step === -5 && same) return is(0.45, 'one semitone up, an audible lift')
  return is(Math.max(0, 0.3 - 0.05 * d), 'keys clash if the melodies overlap')
}

/** Tempo change needed to line the beats up, also trying half and double time. */
export function tempoMatch(from, to, { halves = true, tolerance = 6 } = {}) {
  if (!(from > 0) || !(to > 0)) return null
  let best = null
  for (const [k, name] of halves ? [[1, ''], [0.5, 'half time, '], [2, 'double time, ']] : [[1, '']]) { const pct = (from / (to * k) - 1) * 100; if (!best || Math.abs(pct) < Math.abs(best.pct) - 1e-9) best = { pct, k, name } }
  return { ...best, score: Math.exp(-((best.pct / tolerance) ** 2) * 1.2), why: `${from.toFixed(0)} → ${to.toFixed(0)} BPM: ${best.name}${Math.abs(best.pct) < 0.05 ? 'no change needed' : `${best.pct > 0 ? 'speed up' : 'slow down'} ${Math.abs(best.pct).toFixed(1)}%`}` }
}

export const WEIGHTS = { key: 3, bpm: 3, energy: 1.5, genre: 1.5, timbre: 1.5, rhythm: 1, artist: 1, recency: 0.5, discovery: 0.5, familiarity: 0.5, history: 0.5 }
export const WEIGHT_NAMES = { key: 'Musical key', bpm: 'Tempo', energy: 'Energy', genre: 'Similar genre', timbre: 'Similar timbre', rhythm: 'Similar rhythm', artist: 'Different artist', recency: 'Not heard lately', discovery: 'New to me', familiarity: 'Familiar', history: 'My usual' }

/**
 * Scores going from one song to the next, 0 to 1, with a reason for every part. Facts that are not known are left out of the
 * score (never counted as zero) and lower `known`, the share of the weights that could be judged.
 * Songs: { key, mode, bpm, energy (0-1), genres: [[id, share]], artists: [ids], lastPlayed, plays }
 */
export function transition(a, b, { weights = WEIGHTS, likeness, sound, energyStep = 0, now = Date.now(), maxPlays = 1, halves = true } = {}) {
  const parts = [], put = (id, r) => { if (r && weights[id] > 0) parts.push({ id, name: WEIGHT_NAMES[id], weight: weights[id], score: r.score, why: r.why }) }, days = b.lastPlayed == null ? null : (now - b.lastPlayed) / 864e5
  put('key', keyMatch(a, b)); put('bpm', tempoMatch(a.bpm, b.bpm, { halves }))
  if (a.energy != null && b.energy != null) { const d = b.energy - a.energy - energyStep; put('energy', { score: Math.max(0, 1 - Math.abs(d) * 2.5), why: `energy ${Math.round(a.energy * 100)} → ${Math.round(b.energy * 100)}` }) }
  if (likeness && a.genres?.length && b.genres?.length) { const s = likeness(a.genres, b.genres); put('genre', { score: s, why: s >= 0.99 ? 'same genres' : `genres ${Math.round(s * 100)}% alike` }) }
  // sound(a, b): { timbre, rhythm }, each the share of song pairs that are less alike than these two; null when one of them hasn't been analysed
  if (sound && (weights.timbre > 0 || weights.rhythm > 0)) { const s = sound(a, b); if (s) { const say = (v, n) => ({ score: v, why: `${n} closer than ${Math.round(v * 100)}% of song pairs` }); put('timbre', say(s.timbre, 'timbre')); put('rhythm', say(s.rhythm, 'rhythm')) } }
  if (a.artists?.length && b.artists?.length) { const same = b.artists.some(x => a.artists.includes(x)); put('artist', { score: same ? 0 : 1, why: same ? 'same artist again' : 'different artist' }) }
  if (b.plays != null) {
    put('recency', { score: days === null ? 1 : 1 - Math.exp(-days / 30), why: days === null ? 'never played' : days < 1 ? 'played today' : `last played ${Math.round(days)} days ago` })
    put('discovery', { score: b.plays ? Math.exp(-b.plays / 3) : 1, why: b.plays ? `${b.plays} plays so far` : 'new to you' })
    put('familiarity', { score: 1 - Math.exp(-b.plays / 5), why: `${b.plays} plays` })
  }
  if (b.usual != null) put('history', { score: b.usual, why: `fits your usual listening ${Math.round(b.usual * 100)}%` })
  const w = parts.reduce((s, p) => s + p.weight, 0), all = Object.values(weights).reduce((s, x) => s + Math.max(0, x), 0)
  return { score: w ? parts.reduce((s, p) => s + p.weight * p.score, 0) / w : null, known: all ? w / all : 0, parts }
}

/** Energy the set should have at each point, 0-1. */
export const CURVES = { level: { name: 'Steady', at: () => null }, build: { name: 'Build up', at: t => 0.35 + 0.55 * t }, wave: { name: 'Waves', at: t => 0.6 + 0.25 * Math.sin(t * Math.PI * 4 - Math.PI / 2) }, peak: { name: 'Peak, then ease off', at: t => 0.4 + 0.5 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) }, cool: { name: 'Wind down', at: t => 0.8 - 0.5 * t } }

/** A curve drawn by hand: points [[0-1, energy], …], straight lines between them. */
export function drawnCurve(points) { const p = [...points].sort((a, b) => a[0] - b[0]); return t => { if (!p.length) return null; if (t <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (t <= p[i][0]) { const [x, y] = p[i - 1], [u, v] = p[i]; return u === x ? v : y + (v - y) * (t - x) / (u - x) } return p.at(-1)[1] } }
/**
 * Orders songs so each one follows well from the last. Picks among the best few at random (seeded) so results vary but can be repeated.
 * artistGap: songs before the same artist may return. maxPerArtist: most songs by one artist.
 */
export function smartShuffle(songs, { length = songs.length, start = null, weights = WEIGHTS, artistGap = 3, maxPerArtist = Infinity, curve = 'level', chance = 0.25, seed = 1, likeness, sound, now, halves } = {}) {
  const random = rng(seed), left = songs.slice(), used = new Map(), out = [], reasons = [], shape = Array.isArray(curve) ? drawnCurve(curve) : CURVES[curve]?.at ?? (() => null)
  const take = s => { left.splice(left.indexOf(s), 1); out.push(s); for (const a of s.artists ?? []) used.set(a, [(used.get(a)?.[0] ?? 0) + 1, out.length]) }
  const allowed = s => (s.artists ?? []).every(a => { const u = used.get(a); return !u || (u[0] < maxPerArtist && out.length - u[1] >= artistGap) })
  if (!left.length) return { songs: [], reasons, stopped: null }
  take(start && left.includes(start) ? start : left[random.int(left.length)]); reasons.push(null)
  while (out.length < length && left.length) {
    const prev = out.at(-1), goal = shape(out.length / Math.max(1, length - 1)), pool = left.filter(allowed)
    if (!pool.length) return { songs: out, reasons, stopped: 'The artist limits leave no song that may come next.' }
    const scored = pool.map(s => { const t = transition(prev, s, { weights, likeness, sound, now, halves, energyStep: goal === null || prev.energy == null ? 0 : goal - prev.energy }); let v = t.score ?? 0.5; if (goal !== null && s.energy != null) v = v * 0.6 + 0.4 * (1 - Math.min(1, Math.abs(s.energy - goal) * 2)); return [v * (0.6 + 0.4 * t.known), s, t] }).sort((x, y) => y[0] - x[0])
    const top = scored.slice(0, Math.max(1, Math.round(1 + chance * 12))), pick = top[Math.max(0, random.weighted(top.map(x => Math.exp((x[0] - top[0][0]) * 14))))]
    take(pick[1]); reasons.push(pick[2])
  }
  return { songs: out, reasons, stopped: null }
}

/** The smoothest chain of songs from one to another. Each step may use the `width` best followers. */
export function harmonicPath(from, to, pool, { weights = { key: 3, bpm: 3, energy: 1 }, width = 24, halves, sound } = {}) {
  const all = [from, ...pool.filter(s => s !== from && s !== to), to], memo = new Map()
  const near = i => { if (!memo.has(i)) memo.set(i, all.map((s, j) => { if (i === j) return null; const t = transition(all[i], s, { weights, halves, sound }); return t.score === null ? null : [j, 0.08 + (1 - t.score) ** 1.5] }).filter(Boolean).sort((a, b) => a[1] - b[1]).slice(0, width).concat(i !== all.length - 1 ? (() => { const t = transition(all[i], to, { weights, halves, sound }); return t.score === null ? [] : [[all.length - 1, 0.08 + (1 - t.score) ** 1.5]] })() : [])); return memo.get(i) }
  const r = shortestPath(near, new Map([[0, 0]]), new Map([[all.length - 1, 0]]))
  return r && { songs: r.path.map(i => all[i]), reasons: r.path.map((i, k) => k ? transition(all[r.path[k - 1]], all[i], { weights, halves, sound }) : null) }
}

export const phraseSeconds = (bpm, bars = 16, beats = 4) => bpm > 0 ? (bars * beats * 60) / bpm : null
/** Length of a set when each song overlaps the next by `overlap` ms. Songs of unknown length are counted, not guessed. */
export function setLength(songs, overlap = 0) { let ms = 0, unknown = 0, n = 0; for (const s of songs) s.d > 0 ? (ms += s.d, n++) : unknown++; return { ms: Math.max(0, ms - overlap * Math.max(0, n - 1)), unknown } }

/** Beat times in seconds. Snaps a moment to the closest beat, or gives the loop of n beats that starts there. */
export function nearestBeat(beats, t) { if (!beats?.length) return null; let lo = 0, hi = beats.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; beats[m] < t ? lo = m + 1 : hi = m } return lo && t - beats[lo - 1] <= beats[lo] - t ? lo - 1 : lo }
export function beatLoop(beats, t, count) { const i = nearestBeat(beats, t); return i === null || i + count >= beats.length ? null : [beats[i], beats[i + count]] }
