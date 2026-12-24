import { plain } from './dict.mjs'
import { KEYS, fromCamelot } from './harmony.mjs'

/**
 * Turns a sentence like "20 sad fast songs from the 90s I played at night, not by Nova" into filters. A fixed set of rules:
 * what was understood comes back as chips, and what wasn't comes back as words, so nothing is silently ignored.
 */
const SOUND = { // word: [measure, op, value, how it is shown]
  energetic: ['energy', '>', 0.7], intense: ['energy', '>', 0.8], hard: ['energy', '>', 0.8], aggressive: ['energy', '>', 0.8], heavy: ['energy', '>', 0.75], calm: ['energy', '<', 0.4], chill: ['energy', '<', 0.5], relaxed: ['energy', '<', 0.45], quiet: ['energy', '<', 0.35], soft: ['energy', '<', 0.4], mellow: ['energy', '<', 0.5],
  sad: ['valence', '<', 0.35], dark: ['valence', '<', 0.3], melancholic: ['valence', '<', 0.35], gloomy: ['valence', '<', 0.3], happy: ['valence', '>', 0.65], bright: ['valence', '>', 0.6], cheerful: ['valence', '>', 0.65], uplifting: ['valence', '>', 0.55], fast: ['bpm', '>', 135], slow: ['bpm', '<', 95], danceable: ['dance', '>', 0.7], dancy: ['dance', '>', 0.7], acoustic: ['acoustic', '>', 0.6], electronic: ['acoustic', '<', 0.1], instrumental: ['instrumental', '>', 0.5], live: ['live', '>', 0.7], loud: ['loud', '>', -6],
}
const TIMES = { night: ['hours', 0], morning: ['hours', 1], afternoon: ['hours', 2], evening: ['hours', 3], weekend: ['week', 1], weekday: ['week', 0], winter: ['seasons', 0], spring: ['seasons', 1], summer: ['seasons', 2], autumn: ['seasons', 3], fall: ['seasons', 3] }
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], UNIT = { day: 1, week: 7, month: 30.44, year: 365.25 }
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, twenty: 20, fifty: 50, hundred: 100 }, N = '(\\d+(?:\\.\\d+)?|' + Object.keys(NUM).join('|') + ')', val = s => NUM[s] ?? +s
const QUIET = new Set('a an the me my i ive we songs song tracks track music some of for to that which is are and or with in on at by from find show give play played listen listened listening heard hear please any all it its was were have has had when during while sounding sounds sound really very quite bit something stuff want need get list playlist ones around about'.split(' '))

/** names(text) → [{ kind: 'artist'|'genre'|'song', i, n }] finds known names; exact ones only. */
export function parseAsk(text, { names = () => [], now = Date.now() } = {}) {
  let s = ' ' + text.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[,;.!?]+(?=\s|$)/g, ' , ').replace(/\s+/g, ' ') + ' '; const f = [], sort = { by: null, down: true }; let limit = 50
  /** Finds every match. g returns false to leave the words alone, or a text to put back (words that weren't part of it). */
  const take = (re, g) => { let m, from = 0; const r = new RegExp(re, 'g'); for (;;) { r.lastIndex = from; m = r.exec(s); if (!m) break; const x = g(m); if (x === false) { from = m.index + Math.max(1, m[0].length - 1); continue } const back = typeof x === 'string' ? ` , ${x} ` : ' , '; s = s.slice(0, m.index) + back + s.slice(m.index + m[0].length); from = m.index } }, add = (o, chip) => f.push({ ...o, chip })
  const not = (w, i) => /(?:\bnot|\bwithout|\bno|\bexcept|\bbut not)\s+(?:too\s+|very\s+)?$/.test(s.slice(0, i)), cutNot = () => { s = s.replace(/\b(?:but not|not|without|no|except)\s+(?:too\s+|very\s+)?(?= , )/g, ' ') }
  // quoted or named things first, so words inside a name aren't read as filters
  take('"([^"]+)"', m => { const l = names(m[1]); if (!l.length) return false; add({ type: l[0].kind, i: l[0].i, no: not(s, m.index) }, l[0].n) })
  take(`\\b(not |except |without )?(by|from) ((?:(?!,| (?:from|that|which|i|with|under|over|at|in|before|after|between|and not|but|played|released)\\b).)+)`, m => { const words = m[3].trim().split(' '); for (let k = words.length; k > 0; k--) { const q = words.slice(0, k).join(' '), l = names(q).filter(x => x.kind === 'artist'); if (l.length && !(m[2] === 'from' && /^(the )?\d/.test(q))) { add({ type: 'artist', i: l[0].i, no: !!m[1] }, `${m[1] ? 'not ' : ''}by ${l[0].n}`); return words.slice(k).join(' ') } } return false })
  take(`\\b(?:like|similar to|sounds like) ((?:(?!,| (?:but|from|that|which|with|under|over|before|after)\\b).)+)`, m => { const words = m[1].trim().split(' '); for (let k = words.length; k > 0; k--) { const l = names(words.slice(0, k).join(' ')); const x = l.find(q => q.kind === 'song') ?? l[0]; if (x) { add({ type: 'like', kind: x.kind, i: x.i }, `like ${x.n}`); return words.slice(k).join(' ') } } return false })
  // genres of several words (“dark ambient”), before their words are read one by one
  { const w = s.split(' '); for (let i = 0; i < w.length; i++) for (let k = 5; k > 1; k--) { const run = w.slice(i, i + k); if (run.length < k || run.some(x => !x || x === ',') || QUIET.has(run[0]) || QUIET.has(run.at(-1))) continue; const g = names(run.join(' ')).find(x => x.kind === 'genre'); if (!g) continue; const no = /^(not|without|no|except)$/.test(w[i - 1] ?? ''); add({ type: 'genre', i: g.i, no }, `${no ? 'not ' : ''}${g.n}`); w.splice(no ? i - 1 : i, no ? k + 1 : k, ','); break } s = w.join(' ') }
  // numbers with a unit
  const range = (unit, type, show, scale = 1) => {
    take(`\\bbetween ${N} and ${N} ?(?:${unit})\\b`, m => add({ type, from: val(m[1]) * scale, to: val(m[2]) * scale }, `${m[1]} to ${m[2]} ${show}`)); take(`\\b${N} ?(?:-|–|to) ?${N} ?(?:${unit})\\b`, m => add({ type, from: val(m[1]) * scale, to: val(m[2]) * scale }, `${m[1]} to ${m[2]} ${show}`))
    take(`\\b(?:under|below|less than|fewer than|shorter than|slower than|at most|up to) ${N} ?(?:${unit})\\b`, m => add({ type, to: val(m[1]) * scale }, `under ${m[1]} ${show}`)); take(`\\b(?:over|above|more than|longer than|faster than|at least) ${N} ?(?:${unit})\\b`, m => add({ type, from: val(m[1]) * scale }, `over ${m[1]} ${show}`))
  }
  range('bpm|beats per minute', 'bpm', 'BPM'); take(`\\b(?:around |about |near |at )?${N} ?bpm\\b`, m => add({ type: 'bpm', from: val(m[1]) * 0.96, to: val(m[1]) * 1.04 }, `about ${m[1]} BPM`)); range('min|mins|minutes?', 'length', 'min', 6e4); range('plays|times', 'plays', 'plays')
  // when it was played
  take(`\\b(?:(?:i )?(?:haven't|havent|have not|not) (?:heard|played|listened to)|unheard|unplayed)(?: (?:in|for|since))?(?: over| more than)? ${N} (day|week|month|year)s?\\b`, m => add({ type: 'last', to: now - val(m[1]) * UNIT[m[2]] * 864e5 }, `not heard for ${m[1]} ${m[2]}${val(m[1]) > 1 ? 's' : ''}`))
  take(`\\b(?:i )?(?:played|heard|listened to|discovered|found)?\\s*(?:in |during |over )?(?:the )?(?:last|past) (?:${N} )?(day|week|month|year)s?\\b`, m => { const k = val(m[1] ?? 1), found = /discovered|found/.test(m[0]); add({ type: found ? 'first' : 'during', from: now - k * UNIT[m[2]] * 864e5 }, `${found ? 'found' : 'played'} in the last ${m[1] ? m[1] + ' ' : ''}${m[2]}${k > 1 ? 's' : ''}`) })
  const span = (y, mo) => [new Date(y, mo ?? 0, 1).getTime(), new Date(y, mo === undefined ? 12 : mo + 1, 1).getTime()]
  take(`\\b(?:i )?(played|heard|listened to|loved|discovered|found)(?: \\w+)? (?:in|during|back in) (?:(${MONTHS.join('|')}) )?((?:19|20)\\d\\d)\\b`, m => { const mo = m[2] ? MONTHS.indexOf(m[2]) : undefined, [a, b] = span(+m[3], mo), found = /discovered|found/.test(m[1]); add({ type: found ? 'first' : 'during', from: a, to: b }, `${found ? 'found' : 'played'} in ${m[2] ? m[2][0].toUpperCase() + m[2].slice(1) + ' ' : ''}${m[3]}`) })
  // when it came out
  take(`\\b(?:from |in |of )?(?:the )?(early |mid |late )?(?:19|20)?([0-9])0'?s\\b`, m => { const full = /(19|20)\d0/.exec(m[0]), d = +m[2], y = full ? +full[0] : d <= 2 ? 2000 + d * 10 : 1900 + d * 10, w = m[1]?.trim(), [a, b] = w === 'early' ? [0, 3] : w === 'mid' ? [3, 7] : w === 'late' ? [7, 10] : [0, 10]; add({ type: 'year', from: y + a, to: y + b }, `released in the ${w ? w + ' ' : ''}${y}s`) })
  take('\\b(?:released |out |made )?(before|after|since) ((?:19|20)\\d\\d)\\b', m => add({ type: 'year', ...(m[1] === 'before' ? { to: +m[2] } : { from: +m[2] + (m[1] === 'after' ? 1 : 0) }) }, `released ${m[1]} ${m[2]}`)); take('\\b(?:between )((?:19|20)\\d\\d) and ((?:19|20)\\d\\d)\\b', m => add({ type: 'year', from: +m[1], to: +m[2] + 1 }, `released ${m[1]} to ${m[2]}`)); take('\\b(?:from|in|released in|of)? ?((?:19|20)\\d\\d)\\b', m => add({ type: 'year', from: +m[1], to: +m[1] + 1 }, `released in ${m[1]}`))
  take(`\\b(?:(?:i )?(?:mostly |usually )?(?:play(?:ed)?|hear|heard|listen(?:ed)? to) )?(?:at |in the |on |in |for |during |late )?(?:the |a )?(${Object.keys(TIMES).join('|')})s?\\b`, m => add({ type: 'time', by: TIMES[m[1]][0], part: TIMES[m[1]][1], no: not(s, m.index) }, `mostly ${{ hours: m[1] === 'night' ? 'at ' : 'in the ', week: 'on the ', seasons: 'in ' }[TIMES[m[1]][0]]}${m[1]}`))
  // keys
  take(`\\b(?:in )?([a-g])(?: ?(flat|sharp|b|♭|#|♯))? (minor|major)\\b`, m => { const base = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1]], k = (base + (/flat|b|♭/.test(m[2] ?? '') ? 11 : m[2] ? 1 : 0)) % 12; add({ type: 'key', key: k, mode: m[3] === 'major' ? 1 : 0 }, `${KEYS[k]} ${m[3]}`) }); take('\\b(?:in )?(1[0-2]|[1-9])([ab])\\b', m => { const k = fromCamelot((m[1] + m[2]).toUpperCase()); add({ type: 'key', key: k.key, mode: k.mode }, (m[1] + m[2]).toUpperCase()) }); take('\\b(?:in )?(?:a )?(minor|major)(?: keys?)?\\b', m => add({ type: 'mode', mode: m[1] === 'major' ? 1 : 0 }, `${m[1]} key`))
  // habits
  take('\\bnever (?:played|heard)\\b|\\bunplayed\\b', () => add({ type: 'plays', to: 0 }, 'never played')); take('\\b(?:my |in my )?(?:liked|saved|favou?rited?)(?: songs)?\\b', () => add({ type: 'liked' }, 'liked')); take('\\bforgotten\\b', () => { add({ type: 'last', to: now - 365 * 864e5 }, 'not heard for a year'); add({ type: 'plays', from: 10 }, 'over 10 plays') })
  take('\\b(?:most played|top|biggest|favou?rites?)\\b', () => { sort.by = 'plays'; sort.down = true }); take('\\b(?:least played|rarest|obscure|unpopular)\\b', () => { sort.by = 'plays'; sort.down = false }); take('\\b(?:newest|latest|recent|recently)\\b', () => { sort.by = 'last'; sort.down = true })
  take(`\\b(?:not |without )?(?:too )?(${Object.keys(SOUND).join('|')})\\b`, m => { const [k, op, v] = SOUND[m[1]], no = /^not |^without /.test(m[0]) || not(s, m.index), up = (op === '>') !== no; add({ type: 'sound', k, ...(up ? { from: v } : { to: v }), word: m[1], no }, no ? `not ${m[1]}` : m[1]) })
  take(`(?<=^| , | )(?:top |best |first )?${N} (?=(?:\\w+ ){0,4}?(?:songs|tracks|song)\\b| ,)`, m => { const n = val(m[1]); if (!(n >= 1 && n <= 1000) || /^(a|an|one) $/.test(m[0])) { return false } limit = Math.round(n) })
  // genres and leftover names: the longest run of words that is a name
  cutNot(); const words = s.split(/\s+/).filter(Boolean), left = []
  for (let i = 0; i < words.length;) { if (words[i] === ',') { i++; continue } let hit = null; for (let k = Math.min(5, words.length - i); k > 0 && !hit; k--) { const run = words.slice(i, i + k); if (run.includes(',') || run.every(w => QUIET.has(w))) continue; const l = names(run.join(' ')), x = l.find(q => q.kind === 'genre') ?? l.find(q => q.kind === 'artist' && (k > 1 || plain(run[0]).length > 3)); if (x) hit = [x, k] } const no = /^(not|without|no|except)$/.test(words[i - 1] ?? '') || /^(not|without|no|except)$/.test(left.at(-1) ?? ''); if (hit) { if (no) left.pop(); add({ type: hit[0].kind, i: hit[0].i, no }, `${no ? 'not ' : ''}${hit[0].n}`); i += hit[1] } else { if (!QUIET.has(words[i])) left.push(words[i]); i++ } }
  return { filters: f, sort, limit, unknown: left }
}

/**
 * Runs the filters over songs: { t, plays, first, last, year, length, bpm, key, mode, energy, …, artists, genres, liked }.
 * A song whose value isn't known can't pass a filter on it; how many were left out for that reason is counted.
 */
export function runAsk({ filters, sort, limit }, songs, { played = () => 0, share = () => 0, like } = {}) {
  let blind = 0; const out = [], inside = (v, f) => (f.from === undefined || v >= f.from) && (f.to === undefined || v < f.to), late = filters.filter(f => f.type === 'during' || f.type === 'time' || f.type === 'like')
  for (const s of songs) {
    let ok = true, missing = false
    for (const f of filters) {
      if (late.includes(f)) continue; let r
      if (f.type === 'sound' || f.type === 'bpm') { const v = s[f.k ?? 'bpm']; if (v === null || v === undefined) { missing = true; r = false } else r = inside(v, f) || (f.type === 'bpm' && (inside(v * 2, f) || inside(v / 2, f)) && f.from !== undefined && f.to !== undefined) }
      else if (f.type === 'key' || f.type === 'mode') { if (s.key === null || s.key === undefined) { missing = true; r = false } else r = s.mode === f.mode && (f.type === 'mode' || s.key === f.key) }
      else if (f.type === 'year' || f.type === 'length') { const v = s[f.type]; if (!v) { missing = true; r = false } else r = inside(v, f) }
      else if (f.type === 'plays') r = f.to === 0 ? s.plays === 0 : inside(s.plays, f)
      else if (f.type === 'last' || f.type === 'first') r = s.plays > 0 && inside(s[f.type], f)
      else if (f.type === 'artist') r = s.artists.includes(f.i) !== !!f.no
      else if (f.type === 'genre') r = s.genres.includes(f.i) !== !!f.no
      else if (f.type === 'liked') r = !!s.liked
      else r = true
      if (!r) { ok = false; if (!missing) break }
    }
    if (!ok) { if (missing) blind++; continue }
    let score = 1; for (const f of late) { if (f.type === 'during') { const n = played(s.t, f); if (!n) { score = -1; break } score *= Math.log1p(n) } else if (f.type === 'time') { const x = share(s.t, f); if (!(x.n >= 4) || x.share < x.usual * 1.5 === !f.no) { score = -1; break } } else { const v = like?.(s, f); if (v === null || v === undefined || v < 0.6) { if (v === null || v === undefined) blind++; score = -1; break } score *= v * v } }
    if (score > 0) out.push({ s, score })
  }
  const by = sort.by ?? (late.some(f => f.type !== 'time') ? 'score' : 'plays'); out.sort((a, b) => (by === 'score' ? b.score - a.score : (sort.down ? 1 : -1) * (b.s[by] - a.s[by])) || b.s.plays - a.s.plays); return { total: out.length, blind, songs: out.slice(0, limit).map(x => x.s.t) }
}
