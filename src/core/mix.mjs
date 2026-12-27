/** The arithmetic of mixing two songs. No page and no Spotify in here, so it can be tested. Times in seconds unless they say ms. */
import { nearestBeat, keyMatch, transpose } from './harmony.mjs'

/** The tempo change that makes `from` BPM fit `to` BPM. Half and double time count as fitting. Null when a tempo isn't known. */
export function matchRate(from, to) { if (!(from > 0 && to > 0)) return null; let r = to / from; while (r > Math.SQRT2) r /= 2; while (r < Math.SQRT1_2) r *= 2; return r }
/** Volume of the left and right deck for a crossfader at x (-1 to 1). In the middle both are fully open. */
export const crossfade = x => [x <= 0 ? 1 : Math.cos(Math.min(1, x) * Math.PI / 2), x >= 0 ? 1 : Math.cos(Math.max(-1, x) * Math.PI / 2)]
/** The last whole beats before `t`, ending on a bar line if there is one: { start, end }. Null when the song has no beats or not enough of them yet. */
export function lastBeats(beats, bars, t, count) {
  if (!beats?.length) return null
  let e = nearestBeat(beats, t); if (e === null) return null; while (e > 0 && beats[e] > t + 0.02) e--
  if (count >= 4 && bars?.length) { let b = nearestBeat(bars, t); while (b > 0 && bars[b] > t + 0.02) b--; const i = nearestBeat(beats, bars[b]); if (i !== null && Math.abs(beats[i] - bars[b]) < 0.06 && i <= e && i >= count) e = i }
  return e - count < 0 ? null : { start: beats[e - count], end: beats[e] }
}
/** Where `t` lies on the beat grid, as a number of beats: 12.25 is a quarter past beat 12. Null outside the grid. */
export function beatAt(beats, t) {
  if (!beats || beats.length < 2) return null; let lo = 0, hi = beats.length - 1; if (t < beats[0] || t >= beats[hi]) return null
  while (hi - lo > 1) { const m = (lo + hi) >> 1; beats[m] <= t ? lo = m : hi = m } return lo + (t - beats[lo]) / (beats[hi] - beats[lo])
}
/** How far apart two beats are, -0.5 to 0.5. Positive: `a` is ahead. */
export const offBeat = (a, b) => { const d = (a - b) % 1; return d > 0.5 ? d - 1 : d <= -0.5 ? d + 1 : d }
/** The loop's speed for the next moment: its matched tempo, nudged by at most 6% until the beats meet. */
export const nudge = (rate, off) => Math.min(2, Math.max(0.5, rate * (1 + Math.max(-0.06, Math.min(0.06, off * 0.35)))))
/** Whole beats from `beat` to the start of the bar it is in, 0-3, using the song's own bar lines. */
export function beatInBar(beats, bars, t) { if (!bars?.length || !beats?.length) return null; let b = nearestBeat(bars, t); while (b > 0 && bars[b] > t + 0.02) b--; const i = nearestBeat(beats, bars[b]), at = beatAt(beats, t); return at === null || bars[b] > t + 0.02 ? null : ((Math.floor(at + 0.02) - i) % 4 + 4) % 4 }
/** Where the next song should come in: its first cue, else the first strong section, else the first bar line. */
export function wayIn(song) { if (song.cues?.length) return song.cues[0].t; const s = song.sections?.find((x, i) => i > 0 && x.start < 40 && x.loudness > (song.sections[0].loudness ?? -60) + 3); return s ? s.start : song.bars?.[0] ?? 0 }
/** Seconds before the end at which an automatic mix should begin, so it is done before Spotify moves on by itself. */
export const mixLead = (bpm, beats) => 14 + 4 + (bpm > 0 ? beats * 60 / bpm : beats / 2)
export const STYLES = { blend: 'Blend', echo: 'Echo out', filter: 'Filter sweep', wash: 'Reverb wash', cut: 'Cut on the bar' }
/**
 * Everything that moves during a mix, at p from 0 to 1. `x` is the crossfader, `out` and `in` what is added to the leaving and the arriving deck.
 * With the bass swap on, the two bass lines never play together.
 */
export function mixAt(p, { style = 'blend', bassSwap = true, from = -1 } = {}) {
  const q = Math.min(1, Math.max(0, p)), ease = v => { const u = Math.min(1, Math.max(0, v)); return u * u * (3 - 2 * u) }, swap = bassSwap ? { out: q < 0.5 ? 0 : -40, in: q < 0.5 ? -40 : 0 } : { out: 0, in: 0 }, to = -from
  const o = { x: from + (to - from) * ease(q), out: { low: swap.out, filter: 0, echo: 0, reverb: 0, open: true }, in: { low: swap.in, filter: 0 } }
  if (style === 'cut') return { x: to, out: { ...o.out, low: 0, open: false }, in: { low: 0, filter: 0 } }
  if (style === 'echo' || style === 'wash') { o.x = q < 0.7 ? from * (1 - ease(q / 0.25)) : to * ease((q - 0.7) / 0.3); o.out[style === 'echo' ? 'echo' : 'reverb'] = ease(q / 0.4) * 0.9; o.out.open = q < 0.5 }
  if (style === 'filter') { o.x = q < 0.8 ? from * (1 - ease(q / 0.25)) : to * ease((q - 0.8) / 0.2); o.out.filter = 0.95 * ease(q); o.out.low = 0; o.in.low = 0; o.in.filter = -0.8 * (1 - ease(q / 0.6)) }
  return o
}
/** Semitones (at most 2 either way) that bring one song into a key that fits another. 0 when it fits already, when nothing close does, or when a key isn't known. */
export function keyShift(a, b) {
  if (a?.key == null || b?.key == null) return 0; const fit = s => keyMatch({ key: transpose(a.key, s), mode: a.mode }, b)?.score ?? 0; if (fit(0) >= 0.8) return 0
  for (const s of [1, -1, 2, -2]) if (fit(s) >= 0.8) return s
  return 0
}
/** Up to eight cue points where a song changes most, on bar lines: [{ t, n }]. The names only say what was measured. */
export function suggestCues(sections, bars, most = 8) {
  if (!sections?.length) return []; const snap = t => { if (!bars?.length) return t; const b = bars[nearestBeat(bars, t)]; return Math.abs(b - t) < 1.5 ? b : t }
  const l = sections.map((s, i) => ({ t: snap(s.start), d: i ? s.loudness - sections[i - 1].loudness : 0, i })); const rest = l.slice(1).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, most - 1)
  return [{ ...l[0], first: true }, ...rest].sort((a, b) => a.t - b.t).filter((x, i, all) => !i || x.t - all[i - 1].t > 1).map(x => ({ t: x.t, n: x.first ? 'Start' : x.d > 1.5 ? 'Gets louder' : x.d < -1.5 ? 'Gets quieter' : 'New part' }))
}
/** Corrects the beat marks with what the drums really do: `measured` and `marked` are seconds the live song is ahead. */
export const trueUp = (bias, measured, marked, sure) => sure < 0.22 || Math.abs(measured) > 0.085 ? bias : Math.max(-0.09, Math.min(0.09, bias + (measured - marked - bias) * 0.6))

/** The tempo of the beat marks around `t`. Spotify's stated tempo and its beat marks don't always agree, and mixing needs the marks. Null without enough of them. */
export function markedBpm(beats, t, around = 16) { if (!beats || beats.length < 5) return null; const i = nearestBeat(beats, t), a = Math.max(0, Math.min(i - 4, beats.length - 1 - around)), b = Math.min(beats.length - 1, a + around); return b - a < 4 ? null : 60 * (b - a) / (beats[b] - beats[a]) }
/** Beats of the live song for each beat of the loop once the tempos are matched: 0.5, 1 or 2. */
export function beatRatio(loopBpm, rate, liveBpm) { const r = liveBpm / (loopBpm * rate); return r > 1.5 ? 2 : r < 0.75 ? 0.5 : 1 }
/** How far the live song is ahead of the loop, in seconds: up to half of the shorter of their beats. */
export function ahead(live, loop, ratio, liveBpm) { const fine = ratio === 0.5 ? 2 : 1; return offBeat(live * fine, loop * (ratio === 2 ? 2 : 1)) * 60 / liveBpm / fine }

/** Colors of the eight cue pads, told apart by hue and lightness. */
export const PADS = ['#ff5d5d', '#ff9f3f', '#f7d44c', '#7ddc6a', '#45d0c5', '#5aa9ff', '#a58bff', '#ff7fc4']
export const PARTS = { Intro: 'var(--spice-misc)', Verse: 'var(--spice-misc)', Build: 'var(--spice-subtext)', Drop: 'var(--spice-button)', Chorus: 'var(--spice-button)', Break: 'var(--spice-misc)', Outro: 'var(--spice-misc)' }
/**
 * Names for a song's parts, guessed from how loud each is and what comes before and after: [{ start, end, name, level }]. `beat`: how much the song is dance music
 * without singing, 0 to 1, which decides between a drop and a chorus. These are estimates; Spotify doesn't say what a part is.
 */
export function nameParts(sections, seconds, beat = 0) {
  if (!sections?.length) return []; const loud = sections.map(s => s.loudness), lo = Math.min(...loud), hi = Math.max(...loud), wide = hi - lo > 2, level = loud.map(l => wide ? (l - lo) / (hi - lo) : 0.6), n = sections.length, ranked = [...level].sort((a, b) => b - a), high = Math.max(0.6, ranked[Math.max(0, Math.ceil(n * 0.35) - 1)])      // at most about a third of a song can be its peak
  return sections.map((s, i) => {
    const v = level[i], before = level[i - 1] ?? 0, after = level[i + 1] ?? 0, end = sections[i + 1]?.start ?? seconds, first = i === 0, last = i === n - 1; let name
    if (n === 1) name = 'Verse'; else if (first && (v < 0.75 || end < 25)) name = 'Intro'; else if (last && (v < 0.8 || seconds - s.start < 25)) name = 'Outro'
    else if (v >= high && (v - before > 0.08 || v >= 0.97)) name = beat > 0.5 ? 'Drop' : 'Chorus'
    else if (v < 0.45 && i > 1) name = after - v > 0.3 && beat > 0.5 ? 'Build' : 'Break'
    else if (after - v > 0.18 && beat > 0.5) name = 'Build'
    else name = 'Verse'
    return { start: s.start, end, name, level: v }
  })
}
/** Where a mix should leave a song, following its parts: the start of the outro, or of a quiet last stretch. Null when nothing suits. */
export function wayOut(parts, seconds, need) { const l = parts?.filter(p => p.start > seconds * 0.45 && seconds - p.start > need); const o = l?.find(p => p.name === 'Outro') ?? l?.filter(p => p.name === 'Break').at(-1); return o ? o.start : null }
/** Applies a listener's own corrections to the beat marks: `shift` seconds, `scale` 2 for twice as many beats or 0.5 for half, `first`: which beat of four starts a bar. */
export function fixGrid(beats, bars, { shift = 0, scale = 1, first = null } = {}) {
  let b = beats; if (scale === 2) b = beats.flatMap((t, i) => i + 1 < beats.length ? [t, (t + beats[i + 1]) / 2] : [t]); if (scale === 0.5) { const at = bars.length ? Math.max(0, nearestBeat(beats, bars[0]) ?? 0) % 2 : 0; b = beats.filter((_, i) => i % 2 === at) }
  b = b.map(t => t + shift); const r = first === null && scale === 1 ? bars.map(t => t + shift) : b.filter((_, i) => i % 4 === (((first ?? 0) % 4) + 4) % 4); return { beats: b, bars: r }
}

// ---------- singing. Known only from lyrics with times, so a song without them is "not known", never "no singing"
/** Stretches with singing: [[from, to]] in seconds. Lines closer than `gap` belong together; a line is never taken to last longer than `most`. */
export function vocalSpans(lines, { gap = 2.5, most = 7 } = {}) {
  const l = (lines ?? []).filter(x => x.words && x.words !== '♪').map(x => x.t).sort((a, b) => a - b), all = (lines ?? []).map(x => x.t).sort((a, b) => a - b), out = []; if (!l.length) return null
  for (const t of l) { const next = all.find(x => x > t + 0.05) ?? Infinity, end = Math.min(next, t + most); out.length && t - out.at(-1)[1] < gap ? out.at(-1)[1] = Math.max(end, out.at(-1)[1]) : out.push([t, end]) } return out
}
export const sungIn = (spans, a, b) => spans?.reduce((s, [x, y]) => s + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0) ?? null
/** The last `count` beats before now without singing, looking back at most `back` loops; null when singing isn't known or never stops. */
export function quietLoop(beats, bars, spans, now, count, back = 6) { if (!spans) return null; let t = now; for (let k = 0; k < back; k++) { const l = lastBeats(beats, bars, t, count); if (!l) return null; if (sungIn(spans, l.start, l.end) < 0.15) return l; t = l.start + 0.01 } return null }
/**
 * Where a song should come in so that nobody sings over the leaving song during `seconds` of mixing: on a bar line, as close to `want` as possible.
 * Returns { t, sung }: `sung` is how much singing is left in it, null when that isn't known.
 */
export function quietEntry(bars, spans, want, seconds, { reach = 45 } = {}) { if (!spans || !bars?.length) return { t: want, sung: null }; let best = { t: want, sung: sungIn(spans, want, want + seconds) }, cost = best.sung; for (const b of bars) { if (b > want + reach) break; if (b < want - reach) continue; const s = sungIn(spans, b, b + seconds), c = s + Math.abs(b - want) * 0.04; if (c < cost - 1e-9) { cost = c; best = { t: b, sung: s } } } return best }

/** Everything about the next mix, before it happens: times, tempo, key and singing. `a` leaves, `b` arrives. */
export function planMix(a, b, { now = 0, beats = 16, hold = 4, arrange = true, sync = true, matchKey = true, voices = true, tempo = 1 } = {}) {
  const long = (a.song?.d ?? 0) / 1000, lead = mixLead(markedBpm(a.beats, now) ?? a.song?.bpm, beats), out = Math.max(now, arrange ? wayOut(a.parts, long, lead) ?? long - lead : long - lead), entry0 = b.entry ?? wayIn(b), bpmA = markedBpm(a.beats, out) ?? a.song?.bpm ?? null, bpmB = (markedBpm(b.beats, entry0) ?? b.song?.bpm ?? null), seconds = bpmB ? beats * 60 / (bpmB * tempo) : beats / 2
  const e = voices && b.entry === null ? quietEntry(b.bars, b.vocals, entry0, seconds) : { t: entry0, sung: sungIn(b.vocals, entry0, entry0 + seconds) }, loop = lastBeats(a.beats, a.bars, out, hold), quiet = voices ? quietLoop(a.beats, a.bars, a.vocals, out, hold) : null, r = sync ? matchRate(bpmA, bpmB ? bpmB * tempo : null) : null
  return { out, entry: e.t, seconds, bpmA, bpmB, rate: r, shift: matchKey ? keyShift(a.song, b.song) : 0, codeA: a.song?.code ?? null, codeB: b.song?.code ?? null, loop: quiet ?? loop, loopSung: a.vocals ? sungIn(a.vocals, (quiet ?? loop)?.start ?? 0, (quiet ?? loop)?.end ?? 0) : null, sung: e.sung, clash: a.vocals && b.vocals ? (sungIn(a.vocals, (quiet ?? loop)?.start ?? 0, (quiet ?? loop)?.end ?? 0) > 0.3 && e.sung > 0.3) : null }
}
/** Seconds until the next beat or bar from beat position `at` (counted in beats, `inBar` 0-3). */
export function untilBeat(at, bpm, every = 1, inBar = 0) { if (at === null || !(bpm > 0)) return 0; const into = every === 1 ? at % 1 : (inBar + at % 1) % every, left = every - into; return (left < 0.04 ? left + every : left) * 60 / bpm }

/** Splits what was played into sets (a break of `gap` ends one) and adds times counted from each set's start. */
export function toSets(history, gap = 45 * 6e4) { const out = []; for (const x of history) { const l = out.at(-1), last = l?.songs.at(-1); if (!l || x.at - last.at > gap + (last.d ?? 0)) out.push({ start: x.at, songs: [] }); const s = out.at(-1); s.songs.push({ ...x, offset: x.at - s.start }) } return out }
const two = n => String(Math.floor(n)).padStart(2, '0')
export const stamp = ms => ms >= 36e5 ? `${Math.floor(ms / 36e5)}:${two(ms / 6e4 % 60)}:${two(ms / 1000 % 60)}` : `${two(ms / 6e4)}:${two(ms / 1000 % 60)}`
/** A track list as people post it, and as a cue sheet other programs read. */
export const trackList = set => set.songs.map((x, i) => `${stamp(x.offset)} ${x.a} – ${x.n}${i && x.mix ? ` (${STYLES[x.mix.style] ?? x.mix.style}, ${x.mix.beats} beats)` : ''}`).join('\n')
export function cueSheet(set, title) { const q = s => `"${String(s ?? '').replace(/"/g, "'")}"`, t = ms => `${two(ms / 6e4)}:${two(ms / 1000 % 60)}:${two(ms % 1000 / 1000 * 75)}`; return [`TITLE ${q(title)}`, `FILE "set.wav" WAVE`, ...set.songs.flatMap((x, i) => [`  TRACK ${two(i + 1)} AUDIO`, `    TITLE ${q(x.n)}`, `    PERFORMER ${q(x.a)}`, `    INDEX 01 ${t(x.offset)}`])].join('\n') + '\n' }
