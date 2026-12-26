/**
 * What a song sounds like, from Spotify's own analysis: about a thousand short stretches with loudness, twelve timbre numbers and twelve notes each.
 * `describe` turns that into some eighty numbers; everything else here compares those. Pure: no page, no Spotify.
 */
export const SOUND_VERSION = 1
const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000
/** The value below which a share `q` of the total weight lies. */
function weighted(pairs, q) { const l = pairs.slice().sort((a, b) => a[0] - b[0]), all = l.reduce((s, x) => s + x[1], 0); let sum = 0; for (const [v, w] of l) { sum += w; if (sum >= q * all) return v } return l.at(-1)?.[0] ?? null }
const usual = beats => { const d = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b); return d[d.length >> 1] ?? null }

/** Returns null when there is too little to go on, which is not the same as a quiet or empty song. */
export function describe(a) {
  const S = a?.segments?.filter(s => s.duration > 0 && s.timbre?.length === 12 && s.pitches?.length === 12) ?? []
  if (S.length < 20) return null
  // the parts that can be heard: 40 dB below the loudest moment and quieter is silence
  const top = Math.max(...S.map(s => s.loudness_max)), H = S.filter(s => s.loudness_max > top - 40), time = H.reduce((s, x) => s + x.duration, 0); if (time < 10) return null
  const mean = Array(12).fill(0), dev = Array(12).fill(0), move = Array(12).fill(0), chroma = Array(12).fill(0)
  for (const s of H) for (let i = 0; i < 12; i++) { mean[i] += s.timbre[i] * s.duration / time; chroma[i] += s.pitches[i] * s.duration / time }
  for (let k = 0; k < H.length; k++) for (let i = 0; i < 12; i++) { dev[i] += (H[k].timbre[i] - mean[i]) ** 2 * H[k].duration / time; if (k) move[i] += Math.abs(H[k].timbre[i] - H[k - 1].timbre[i]) / (H.length - 1) }
  // notes relative to the key, so the same song in another key compares as the same
  const key = a.track?.key >= 0 ? a.track.key : chroma.indexOf(Math.max(...chroma)), sum = chroma.reduce((s, x) => s + x, 0) || 1, notes = chroma.map((_, i) => chroma[(i + key) % 12] / sum), spread = -notes.reduce((s, p) => s + (p > 0 ? p * Math.log2(p) : 0), 0) / Math.log2(12)
  const beats = a.beats?.map(b => b.start) ?? [], step = usual(beats)
  return {
    v: SOUND_VERSION, mean: mean.map(r2), dev: dev.map(x => r2(Math.sqrt(x))), move: move.map(r2), notes: notes.map(r3), spread: r3(spread), minor: a.track?.key >= 0 ? (a.track.mode ? 0 : 1) : null, bpm: step ? r2(60 / step) : null,
    ...rhythm(S, beats, top), ...dynamics(S, a.track?.loudness ?? null, top), len: Math.round(a.track?.duration ?? S.at(-1).start + S.at(-1).duration),
  }
}
/** Only part of a song, as if it were a song of its own. Loudness is measured from that part, because Spotify's number is for the whole song. */
export function clip(a, from, to) {
  const inside = l => (l ?? []).filter(x => x.start >= from - 0.05 && x.start < to), segments = inside(a.segments).map(s => ({ ...s, start: s.start - from })); if (!segments.length) return null
  let e = 0, d = 0; for (const s of segments) { e += 10 ** (s.loudness_max / 10) * s.duration; d += s.duration } return { track: { ...a.track, loudness: d ? 10 * Math.log10(e / d) - 3 : null, duration: to - from }, segments, beats: inside(a.beats).map(b => ({ ...b, start: b.start - from })), bars: inside(a.bars).map(b => ({ ...b, start: b.start - from })) }
}
/** Spotify's sections, with ones shorter than `least` seconds joined to the one before: [[from, to]]. */
export function sectionsOf(a, least = 12) { const l = a?.sections?.filter(s => s.duration > 0) ?? [], out = []; for (const s of l) { const end = s.start + s.duration; if (out.length && (s.duration < least || out.at(-1)[1] - out.at(-1)[0] < least)) out.at(-1)[1] = end; else out.push([s.start, end]) } return out }
/** Every section described: [{ from, to, d }]. Sections with too little in them are left out. */
export const describeSections = a => sectionsOf(a).map(([from, to]) => { const c = clip(a, from, to), d = c && describe(c); return d && { from: Math.round(from * 10) / 10, to: Math.round(to * 10) / 10, d } }).filter(Boolean)
/** When something new is struck: the loudness jumps by at least 4 dB, in a stretch that isn't nearly silent. */
export const onsets = (segments, top = Math.max(...segments.map(s => s.loudness_max))) => segments.filter((s, i) => i && s.loudness_max > top - 30 && s.loudness_max - s.loudness_start >= 4).map(s => s.start + (s.loudness_max_time ?? 0) * 0.5)

/** density: hits a second. perBeat: hits a beat. off: share of hits that don't fall on a beat. steady: how evenly hits are spread over time, 0-1. grid: hits by place inside a beat, in twelfths. */
export function rhythm(segments, beats, top) {
  const hits = onsets(segments, top), end = segments.at(-1).start + segments.at(-1).duration, first = segments[0].start, long = end - first, grid = Array(12).fill(0); let on = 0, placed = 0, j = 0
  for (const t of hits) { while (j + 1 < beats.length && beats[j + 1] <= t) j++; if (j + 1 >= beats.length || t < beats[0]) continue; const p = (t - beats[j]) / (beats[j + 1] - beats[j]); placed++; grid[Math.round(p * 12) % 12]++; if (p < 0.14 || p > 0.86) on++ }
  const win = 5, n = Math.max(1, Math.floor(long / win)), per = Array(n).fill(0); for (const t of hits) per[Math.min(n - 1, Math.floor((t - first) / win))]++; const m = per.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(per.reduce((s, x) => s + (x - m) ** 2, 0) / n)
  return { density: r2(hits.length / long), perBeat: beats.length > 8 ? r2(hits.length / beats.length) : null, off: placed > 20 ? r3(1 - on / placed) : null, steady: m ? r3(1 / (1 + sd / m)) : null, grid: placed > 20 ? grid.map(x => r3(x / placed)) : null }
}
/** Hits a second along the song, in `parts` equal stretches: for drawing. */
export function densityCurve(segments, parts = 60) { const hits = onsets(segments), end = segments.at(-1).start + segments.at(-1).duration, w = end / parts, c = Array(parts).fill(0); for (const t of hits) c[Math.min(parts - 1, Math.floor(t / w))]++; return c.map(x => r2(x / w)) }

/**
 * loud: Spotify's loudness of the whole song in dB. range: dB between the quiet (10%) and loud (95%) moments. full: share of the time within 3 dB of the loudest level.
 * punch: how far hits rise above what was there, in dB. peak: the loudest stretch; near 0 means mastered up to the limit.
 */
export function dynamics(segments, loud, top) {
  const l = segments.filter(s => s.loudness_max > top - 50).map(s => [s.loudness_max, s.duration]), q = p => weighted(l, p), high = q(0.95), all = l.reduce((s, x) => s + x[1], 0)
  const rises = segments.map(s => s.loudness_max - s.loudness_start).filter(x => x >= 2).sort((a, b) => a - b)
  return { loud: loud === null ? null : r2(loud), range: r2(high - q(0.1)), full: r3(l.reduce((s, [v, d]) => s + (v >= high - 3 ? d : 0), 0) / all), punch: rises.length ? r2(rises[rises.length >> 1]) : null, peak: r2(top) }
}

// ---------- comparing
const PARTS = { timbre: d => [...d.mean.slice(1), ...d.dev.slice(1).map(Math.log1p), ...d.move.slice(1).map(Math.log1p)], rhythm: d => [Math.log2((d.bpm ?? 110) / 110 * 2 ** -Math.round(Math.log2((d.bpm ?? 110) / 110))), Math.log1p(d.density), Math.log1p(d.perBeat ?? 1), d.off ?? 0.5, d.steady ?? 0.5, ...(d.grid ?? Array(12).fill(1 / 12))], harmony: d => [...d.notes, d.spread * 2], dynamics: d => [(d.loud ?? -10) / 4, d.range / 6, d.full * 3, (d.punch ?? 8) / 5] }
/** Differences smaller than this mean nothing, however rare they are in a library. Without it, numbers that hardly vary would turn noise into distance. */
const LEAST = { timbre: i => i < 11 ? 4 : 0.14, rhythm: i => [0.03, 0.1, 0.1, 0.04, 0.04][i] ?? 0.02, harmony: i => i < 12 ? 0.006 : 0.03, dynamics: () => 0.12 }
export const PART_NAMES = { timbre: 'Timbre', rhythm: 'Rhythm', harmony: 'Notes', dynamics: 'Dynamics' }
export const PART_WEIGHTS = { timbre: 0.5, rhythm: 0.22, harmony: 0.13, dynamics: 0.15 }

/**
 * A searchable map of songs. Every number is measured against how much it varies in this library, so no single one decides alone.
 * Similarities are ranks: 0.97 means closer than 97% of all pairs of songs here. That is easier to trust than a raw distance, and says nothing about songs that weren't analysed.
 */
export class SoundMap {
  constructor(entries, { sample = 4000, seed = 1 } = {}) {
    this.ids = entries.map(e => e[0]); this.at = new Map(this.ids.map((id, i) => [id, i])); this.parts = {}; const n = entries.length; let s = seed; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
    for (const [name, f] of Object.entries(PARTS)) {
      const rows = entries.map(e => f(e[1])), w = rows[0]?.length ?? 0, mean = Array(w).fill(0), sd = Array(w).fill(0); for (const r of rows) r.forEach((x, i) => { mean[i] += x / n }); for (const r of rows) r.forEach((x, i) => { sd[i] += (x - mean[i]) ** 2 / n })
      const norm = r => r.map((x, i) => Math.max(-4, Math.min(4, (x - mean[i]) / Math.max(Math.sqrt(sd[i]), LEAST[name](i))))), data = new Float32Array(n * w); rows.forEach((r, k) => data.set(norm(r), k * w)); this.parts[name] = { w, data, cut: null, place: d => norm(f(d)) }
    }
    // how far apart two songs of this library usually are
    for (const p of Object.values(this.parts)) { const d = []; if (n > 1) for (let i = 0; i < sample; i++) { const a = Math.floor(rnd() * n) % n; let b = Math.floor(rnd() * n) % n; if (a === b) b = (b + 1) % n; d.push(this.far(p, a, b)) } p.cut = Float32Array.from(d).sort() }
  }
  get size() { return this.ids.length }
  far(p, a, b) { let s = 0; const { w, data } = p; for (let i = 0, x = a * w, y = b * w; i < w; i++, x++, y++) { const d = data[x] - data[y]; s += d * d } return Math.sqrt(s / w) }
  rank(p, d) { const c = p.cut; if (!c.length) return null; let lo = 0, hi = c.length; while (lo < hi) { const m = (lo + hi) >> 1; c[m] < d ? lo = m + 1 : hi = m } return 1 - lo / c.length }
  /** { timbre, rhythm, harmony, dynamics }, each 0-1, or null if either song wasn't analysed. */
  compare(a, b) { const i = this.at.get(a), j = this.at.get(b); if (i === undefined || j === undefined) return null; return Object.fromEntries(Object.entries(this.parts).map(([k, p]) => [k, this.rank(p, this.far(p, i, j))])) }
  /** The songs that sound most like one song: [{ id, score, parts }]. `skip(id)` leaves songs out. */
  near(id, { limit = 40, weights = PART_WEIGHTS, skip = () => false } = {}) {
    const i = this.at.get(id); if (i === undefined) return null; const names = Object.keys(this.parts).filter(k => weights[k] > 0), all = names.reduce((s, k) => s + weights[k], 0) || 1, best = []
    for (let j = 0; j < this.size; j++) { if (j === i || skip(this.ids[j])) continue; let s = 0; for (const k of names) s += weights[k] / all * this.far(this.parts[k], i, j); if (best.length < limit || s < best.at(-1)[0]) { let at = best.length; while (at > 0 && best[at - 1][0] > s) at--; best.splice(at, 0, [s, j]); if (best.length > limit) best.pop() } }
    return best.map(([, j]) => { const parts = this.compare(id, this.ids[j]); return { id: this.ids[j], parts, score: names.reduce((s, k) => s + weights[k] / all * parts[k], 0) } }).sort((a, b) => b.score - a.score)
  }
  /** The closest to a sound that isn't in the map, given by its description. */
  nearTo(d, { limit = 40, weights = PART_WEIGHTS, skip = () => false } = {}) {
    const names = Object.keys(this.parts).filter(k => weights[k] > 0), all = names.reduce((s, k) => s + weights[k], 0) || 1, at = Object.fromEntries(names.map(k => [k, this.parts[k].place(d)])), gap = (k, j) => { const { w, data } = this.parts[k], q = at[k]; let s = 0; for (let i = 0, y = j * w; i < w; i++, y++) { const x = q[i] - data[y]; s += x * x } return Math.sqrt(s / w) }, best = []
    for (let j = 0; j < this.size; j++) { if (skip(this.ids[j])) continue; let s = 0; for (const k of names) s += weights[k] / all * gap(k, j); if (best.length < limit || s < best.at(-1)[0]) { let i = best.length; while (i > 0 && best[i - 1][0] > s) i--; best.splice(i, 0, [s, j]); if (best.length > limit) best.pop() } }
    return best.map(([, j]) => { const parts = Object.fromEntries(names.map(k => [k, this.rank(this.parts[k], gap(k, j))])); return { id: this.ids[j], parts, score: names.reduce((s, k) => s + weights[k] / all * parts[k], 0) } }).sort((a, b) => b.score - a.score)
  }
  /** Checks the map against something it was never told: how often a song's nearest neighbour is by the same artist, against pure chance. */
  check(artistOf, tries = 400) { let hit = 0, n = 0, chance = 0; const count = new Map(); for (const id of this.ids) { const a = artistOf(id); count.set(a, (count.get(a) ?? 0) + 1) } const step = Math.max(1, Math.floor(this.size / tries)); for (let i = 0; i < this.size; i += step) { const a = artistOf(this.ids[i]), same = count.get(a) - 1; if (a === undefined || same < 1) continue; n++; chance += same / (this.size - 1); if (artistOf(this.near(this.ids[i], { limit: 1 })[0]?.id) === a) hit++ } return n ? { songs: n, hit: hit / n, chance: chance / n } : null }
}

// ---------- the library's dynamics
export const RANKS = { range: ['Dynamic range', 'dB', 'Between the quiet and the loud moments of a song'], loud: ['Loudness', 'dB', 'Spotify’s own loudness for the whole song; closer to 0 is louder'], full: ['Time at full level', '%', 'Share of the song within 3 dB of its loudest level. High means heavily limited'], punch: ['Punch', 'dB', 'How far a typical hit rises above what was there before it'], density: ['Rhythmic density', '/s', 'Hits a second'], off: ['Off the beat', '%', 'Hits that don’t land on a beat'] }
/** Songs in order of one measure. Songs without it are left out and counted. */
export function rankBy(entries, by, { top = true, limit = 100 } = {}) { const have = entries.filter(e => e[1][by] !== null && e[1][by] !== undefined), l = have.sort((a, b) => (top ? -1 : 1) * (a[1][by] - b[1][by]) || (a[0] < b[0] ? -1 : 1)); return { rows: l.slice(0, limit).map(([id, d]) => ({ id, value: d[by] })), known: have.length, missing: entries.length - have.length } }
/** Averages per group (artist, album or year) with at least `least` songs, each song counting once. */
export function groupBy(entries, groupOf, by, { least = 4 } = {}) { const m = new Map(); for (const [id, d] of entries) { const v = d[by]; if (v === null || v === undefined) continue; for (const g of [groupOf(id)].flat()) { if (g === undefined || g === null) continue; const o = m.get(g) ?? { sum: 0, n: 0, low: Infinity, high: -Infinity }; o.sum += v; o.n++; o.low = Math.min(o.low, v); o.high = Math.max(o.high, v); m.set(g, o) } } return [...m].filter(x => x[1].n >= least).map(([g, o]) => ({ g, value: o.sum / o.n, n: o.n, low: o.low, high: o.high })).sort((a, b) => b.value - a.value) }
/** What differs between two masters of one song, in words that only repeat the numbers. */
export function compareMasters(a, b) { const out = [], d = (k, much, more, less, unit = 'dB') => { if (a[k] == null || b[k] == null) return; const x = b[k] - a[k]; if (Math.abs(x) >= much) out.push(`${r2(Math.abs(unit === '%' ? x * 100 : x)).toFixed(unit === '%' ? 0 : 1)}${unit === '%' ? ' points' : ' dB'} ${x > 0 ? more : less}`) }; d('loud', 0.7, 'louder', 'quieter'); d('range', 1, 'more range', 'less range'); d('full', 0.08, 'more time at full level', 'less time at full level', '%'); d('punch', 1, 'more punch', 'less punch'); return out }
