import * as S from './stats.mjs'
import { totals, sessions, topOf, artistMinutes } from './aggregate.mjs'
import { attribute, ATTRIBUTIONS } from './genres.mjs'
import { FLAG } from './events.mjs'
import { DAY } from './time.mjs'
import { rng } from './rng.mjs'

/** Every number on the DNA page: what it is called, how it is worked out, and what it means in plain words. */
export const METRICS = [
  ['entropy', 'Genres', 'Shannon entropy', 'bits', 'H = −Σ pᵢ log₂ pᵢ', 'How unpredictable the genre of a random minute is. Higher means more spread out.'],
  ['entropyNorm', 'Genres', 'Normalized entropy', '%', 'H ÷ log₂(genres on the map)', 'Entropy as a share of the most it could be if you played every genre equally.'],
  ['genresEff', 'Genres', 'Effective genres', '', '2ᴴ', 'How many equally played genres would be this varied.'],
  ['genresSim', 'Genres', 'Similarity-adjusted genres', '', 'exp(−Σ pᵢ ln Σⱼ sᵢⱼ pⱼ), s = shared artists ÷ √(size·size)', 'The same count when genres that share artists are treated as partly the same genre (Leinster & Cobbold, order 1).'],
  ['simpson', 'Genres', 'Simpson diversity', '', '1 − Σ pᵢ²', 'The chance that two random minutes are from different genres.'],
  ['genreHhi', 'Genres', 'Genre concentration (HHI)', 'pts', '10,000 × Σ pᵢ²', 'Herfindahl-Hirschman Index. 10,000 would be one single genre.'],
  ['genresKnown', 'Genres', 'Genres touched', '', 'genres with any minutes', 'Genres whose artist lists include someone you played.'],
  ['artistHhi', 'Artists', 'Artist concentration (HHI)', 'pts', '10,000 × Σ pₐ²', 'How much of your time goes to a few artists.'],
  ['artistsEff', 'Artists', 'Effective artists', '', '2^H over artists', 'How many equally played artists would be this varied.'],
  ['artistGini', 'Artists', 'Artist Gini', '', '2Σ i·xᵢ ÷ (n Σx) − (n+1)/n', '0 if every artist got equal time, near 1 if one got almost all of it.'],
  ['artistTop1', 'Artists', 'Most-played artist', '%', 'max(minutes) ÷ minutes', 'Share of your minutes with your most-played artist.'],
  ['artistTop10', 'Artists', 'Top 10 artists', '%', 'Σ top 10 ÷ minutes', 'Share of your minutes with your ten most-played artists.'],
  ['artistHalf', 'Artists', 'Artists behind half your listening', '', 'smallest n with Σ top n ≥ 50%', 'The fewest artists that add up to half of your minutes.'],
  ['albumHhi', 'Albums and songs', 'Album concentration (HHI)', 'pts', '10,000 × Σ p²', 'How much of your time goes to a few albums.'],
  ['albumsEff', 'Albums and songs', 'Effective albums', '', '2^H over albums', 'How many equally played albums would be this varied.'],
  ['replayTop', 'Albums and songs', 'Replay concentration', '%', 'plays of the top 1% of songs ÷ plays', 'Share of plays that go to your most-repeated 1% of songs.'],
  ['repeat', 'Albums and songs', 'Repeat plays', '%', 'plays of songs heard before ÷ plays', 'Plays of a song you had already heard at any earlier time.'],
  ['repeatDay', 'Albums and songs', 'Repeats within a day', '%', 'plays within 24 h of the last play of that song ÷ plays', 'How often you come straight back to a song.'],
  ['novelty', 'Discovery', 'Listening novelty', '%', 'first-ever plays ÷ plays', 'Plays that were the first time you heard that song.'],
  ['artistRate', 'Discovery', 'New artists', 'per 30 days', 'artists first heard ÷ days × 30', 'How quickly you meet artists you had never played.'],
  ['genreRate', 'Discovery', 'New genres', 'per 30 days', 'genres reaching 3 known artists ÷ days × 30', 'A genre counts as discovered when you first hear a third artist from its list.'],
  ['velocity', 'Discovery', 'Exploration velocity', '%', '(JSD − chance) ÷ (1 − chance), months in a row', 'How different each month’s artists are from the month before, after removing the difference chance alone would make.'],
  ['activeDays', 'Habits', 'Days with music', '%', 'days with a play ÷ days', 'Share of days on which anything was played.'],
  ['dayTypical', 'Habits', 'Typical day', 'min', 'median minutes on days with music', 'Half of your listening days were longer than this.'],
  ['steadiness', 'Habits', 'Day-to-day variation', '%', 'standard deviation ÷ mean of daily minutes', 'Low means similar amounts every day. Days without music count as zero.'],
  ['sessions', 'Habits', 'Sessions', '', 'plays less than 30 min apart', 'Separate sittings, split wherever 30 minutes pass without music.'],
  ['sessionTypical', 'Habits', 'Typical session', 'min', 'median session length', 'Half of your sessions were longer than this.'],
  ['obscurity', 'Obscurity', 'Obscurity', '/ 100', '100 − minute-weighted artist popularity', 'Uses Spotify’s popularity score as it is today, not as it was when you listened.'],
].map(([id, group, name, unit, formula, explain]) => ({ id, group, name, unit, formula, explain }))

const PCT = x => x === null ? null : x * 100
const known = (value, extra = {}) => ({ value, status: value === null ? 'missing' : 'exact', ...extra })
const estimate = (value, note, extra = {}) => ({ value, status: value === null ? 'missing' : 'estimate', note, ...extra })

/** ctx: { table, dict, clock, first, genres: { size, nbr, of, meta } | null, genreFirst } */
export function periodStats(ctx, period, { credit = 'split', method = 'equal', runs = 120, seed = 7 } = {}) {
  const { table, dict, clock, first, genres } = ctx, [a, b] = table.range(period.from, period.to), t = totals(table, dict, a, b, { credit })
  const from = Math.max(period.from, table.n ? table.end[0] : 0), to = Math.min(period.to, table.n ? table.end[table.n - 1] + 1 : 0)
  const out = { plays: t.plays, minutes: t.minutes, unknownLength: t.unknown, songs: t.tracks.size, artists: t.artists.size, albums: t.albums.size, from, to, metrics: {} }
  if (!t.plays) return out
  const m = out.metrics, art = [...t.artists.values()], alb = [...t.albums.values()], days = daily(ctx, a, b, from, to)
  const blocks = dayBlocks(ctx, a, b, credit), random = rng(seed), range = blocks && runs ? ranges(blocks, runs, random, dict.artists.rows.length, genres, method) : [], g = genres && attribute(t.artists, genres.of, genres.size, method)
  const early = from < (table.end[0] ?? 0) + 180 * DAY ? 'Your history starts here, so many “first” plays are only the first ones on record.' : null

  if (g && g.mapped > 0) {
    const w = Array.from(g.weights), note = g.share < 0.97 ? `${Math.round((1 - g.share) * 100)}% of these minutes are from artists on no genre list and are left out.` : null
    const near = i => [[i, 1], ...genres.nbr.get(i)]
    const h = S.entropy(w), hh = S.hhi(w), sparse = new Map(w.map((v, i) => [i, v]).filter(x => x[1] > 0))
    Object.assign(m, {
      entropy: estimate(h, note, { range: spread(range[2], h) }), entropyNorm: estimate(PCT(S.normalizedEntropy(w, w.length)), note), genresEff: estimate(2 ** h, note, { range: spread(range[2], h)?.map(x => 2 ** x) }),
      genresSim: estimate(S.similarityDiversity(sparse, near), note), simpson: estimate(1 - hh, note), genreHhi: estimate(hh * 1e4, note, { range: spread(range[3], hh)?.map(x => x * 1e4) }), genresKnown: known(sparse.size),
    })
    out.genreShare = g.share
    out.genreWeights = sparse
  }
  const ah = S.hhi(art), ae = S.entropy(art)
  Object.assign(m, {
    artistHhi: known(ah === null ? null : ah * 1e4, { range: spread(range[0], ah)?.map(x => x * 1e4) }), artistsEff: known(ae === null ? null : 2 ** ae, { range: spread(range[1], ae)?.map(x => 2 ** x) }),
    artistGini: known(S.gini(art)), artistTop1: known(PCT(S.topShare(art, 1))), artistTop10: known(PCT(S.topShare(art, 10))), artistHalf: known(S.countForShare(art)),
    albumHhi: known(alb.length ? S.hhi(alb) * 1e4 : null), albumsEff: known(S.effectiveCount(alb)),
  })
  Object.assign(m, repeats(ctx, a, b, t, early))
  const span = Math.max(1, (to - from) / DAY), inside = x => x >= period.from && x < period.to
  let newArtists = 0; for (const x of first.artists) if (inside(x)) newArtists++
  m.artistRate = span < 7 ? known(null) : (early ? estimate : (v => known(v)))(newArtists / span * 30, early)
  if (ctx.genreFirst) { let n = 0; for (const x of ctx.genreFirst) if (inside(x)) n++; m.genreRate = span < 7 ? known(null) : estimate(n / span * 30, early ?? 'Based on today’s genre lists.') }
  m.velocity = velocity(ctx, from, to, credit, random)
  const minutes = days.map(d => d[1]), active = minutes.filter((x, i) => days[i][2] > 0).sort((x, y) => x - y), avg = S.mean(minutes)
  Object.assign(m, { activeDays: known(PCT(active.length / days.length)), dayTypical: known(S.quantile(active, 0.5)), steadiness: known(days.length > 6 && avg ? PCT(S.deviation(minutes) / avg) : null) })
  const ses = sessions(table, a, b), len = ses.map(s => (s.end - s.start) / 6e4).sort((x, y) => x - y)
  Object.assign(m, { sessions: known(ses.length), sessionTypical: known(S.quantile(len, 0.5)) })
  out.sessions = { hours: ses.reduce((h, s) => { h[clock.hour(s.start)]++; return h }, new Array(24).fill(0)), longest: S.quantile(len, 1), songsTypical: S.quantile(ses.map(s => s.b - s.a).sort((x, y) => x - y), 0.5) }
  Object.assign(out, obscurity(ctx, t)); m.obscurity = out.obscurityMean === null ? known(null) : estimate(out.obscurityMean, `Popularity is known for ${Math.round(out.obscurityKnown * 100)}% of these minutes.`)
  out.top = { artists: topOf(t.artists, 50).map(([i, min]) => [i, min, t.artistPlays.get(i)]), songs: topOf(t.tracks, 50).map(([i, min]) => [i, min, t.trackPlays[i]]), albums: topOf(t.albums, 50).map(([i, min]) => [i, min, t.albumPlays.get(i)]), genres: out.genreWeights ? topOf(out.genreWeights, 50) : [] }
  out.newArtists = newArtists
  out.weights = t.artists
  return out
}

/** Resampled days always hold a little less variety than the real ones, so the spread is re-centred on the measured value. */
const spread = (q, value) => q && value !== null ? [Math.max(0, value + q[0] - q[2]), value + q[1] - q[2]] : null

function dayBlocks({ table, dict, clock }, a, b, credit) {
  const days = [], T = dict.tracks.rows
  let last = null, cur
  for (let i = a; i < b; i++) {
    const d = clock.day(table.end[i])
    if (d !== last) { days.push(cur = new Map()); last = d }
    const ar = T[table.tr[i]].ar, ms = table.ms[i]
    if (!ar?.length || !ms) continue
    if (credit === 'first') cur.set(ar[0], (cur.get(ar[0]) ?? 0) + ms)
    else for (const x of ar) cur.set(x, (cur.get(x) ?? 0) + (credit === 'full' ? ms : ms / ar.length))
  }
  return days.length >= 14 ? days.map(m => [Uint32Array.from(m.keys()), Float64Array.from(m.values())]) : null
}
/** Resamples whole days and measures artists and genres each time. Returns [5%, 95%, middle] for artist HHI and entropy, genre entropy and HHI. */
function ranges(days, runs, random, N, genres, method) {
  // Only artists of this period can appear, so they are renumbered 0, 1, 2… and their genres laid out one after another. The loops below then only touch what matters.
  const here = new Int32Array(N).fill(-1), who = []; for (const [k] of days) for (const a of k) if (here[a] < 0) { here[a] = 0; who.push(a) } who.sort((x, y) => x - y); who.forEach((a, i) => { here[a] = i })
  const n = who.length, list = days.map(([k, v]) => [Int32Array.from(k, a => here[a]), v]), out = [[], [], [], []], w = new Float64Array(n), at = new Int32Array(n + 1), flat = [], part = []
  const names = genres ? [...new Set(who.flatMap(a => genres.of[a] ?? []))].sort((x, y) => x - y) : [], g = genres && new Float64Array(names.length)
  if (genres) { const short = new Map(names.map((x, i) => [x, i])); who.forEach((a, i) => { const l = genres.of[a] ?? [], one = x => method === 'specific' ? 1 / Math.max(1, genres.size[x]) : 1; let z = 0; for (const x of l) z += one(x); const unit = method === 'full' ? 1 : 1 / z; for (const x of l) { flat.push(short.get(x)); part.push(unit * one(x)) } at[i + 1] = flat.length }) }
  const to = Int32Array.from(flat), share = Float64Array.from(part)
  for (let r = 0; r < runs; r++) {
    w.fill(0)
    for (let i = 0; i < list.length; i++) { const d = list[random.int(list.length)], k = d[0], v = d[1]; for (let j = 0; j < k.length; j++) w[k[j]] += v[j] }
    const [h, c] = S.spreadOf(w); out[0].push(c); out[1].push(h)
    if (!g) continue
    g.fill(0)
    for (let a = 0; a < n; a++) { const m = w[a]; if (m > 0) for (let j = at[a]; j < at[a + 1]; j++) g[to[j]] += m * share[j] }
    const [gh, gc] = S.spreadOf(g); out[2].push(gh); out[3].push(gc)
  }
  return out.map(v => { const s = v.filter(x => x !== null).sort((x, y) => x - y); return s.length ? [S.quantile(s, 0.05), S.quantile(s, 0.95), S.quantile(s, 0.5)] : null })
}

/** [day, minutes, plays] for every day of the period, including the silent ones. */
export function daily({ table, clock }, a, b, from, to) {
  const lo = clock.day(from), hi = clock.day(Math.max(from, to - 1)), out = Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, 0, 0])
  for (let i = a; i < b; i++) { const d = out[clock.day(table.end[i]) - lo]; if (!d) continue; d[2]++; d[1] += table.ms[i] / 6e4 }
  return out
}

function repeats({ table, first }, a, b, t, early) {
  const last = new Map()
  let again = 0, soon = 0, fresh = 0
  for (let i = table.find(table.end[a] - DAY); i < b; i++) {
    const k = table.tr[i], e = table.end[i]
    if (i >= a) { first.tracks[k] === e ? fresh++ : again++; const p = last.get(k); if (p !== undefined && e - p < DAY) soon++ }
    last.set(k, e)
  }
  const n = b - a, plays = Array.from(t.trackPlays).filter(x => x > 0), one = Math.max(1, Math.round(plays.length / 100))
  return { replayTop: known(plays.length >= 100 ? PCT(S.topShare(plays, one)) : null), repeat: (early ? estimate : v => known(v))(PCT(again / n), early), repeatDay: known(PCT(soon / n)), novelty: (early ? estimate : v => known(v))(PCT(fresh / n), early) }
}

/** Average change between neighbouring 30-day windows, corrected for the change that random sampling alone produces. */
function velocity(ctx, from, to, credit, random) {
  const W = 30 * DAY, count = Math.floor((to - from) / W)
  if (count < 2) return known(null)
  const { table } = ctx, T = ctx.dict.tracks.rows, N = ctx.dict.artists.rows.length, of = artistMinutes(table, ctx.dict, credit), wins = Array.from({ length: count }, (_, i) => { const [a, b] = table.range(to - (count - i) * W, to - (count - i - 1) * W); const { ids, minutes } = of(a, b); return { plays: b - a, a, b, ids, minutes } }), out = [], p = new Float64Array(N), q = new Float64Array(N), seen = new Uint8Array(N)
  for (let i = 1; i < count; i++) {
    const x = wins[i - 1], y = wins[i]
    if (x.plays < 50 || y.plays < 50) continue
    const both = x.ids.slice(); x.ids.forEach((r, k) => { p[r] = x.minutes[k]; seen[r] = 1 }); y.ids.forEach((r, k) => { q[r] = y.minutes[k]; if (!seen[r]) both.push(r) }); const d = S.jsdAt(both, p, q); for (const r of both) p[r] = q[r] = seen[r] = 0
    const pool = random.shuffle(Int32Array.from({ length: y.b - x.a }, (_, k) => x.a + k)), touched = []
    if (d === null) continue
    for (let k = 0; k < pool.length; k++) { const e = pool[k], ar = T[table.tr[e]].ar; if (!ar) continue; const half = k < x.plays ? p : q, part = table.ms[e] / ar.length; for (let j = 0; j < ar.length; j++) { const r = ar[j]; if (!seen[r]) { seen[r] = 1; touched.push(r) } half[r] += part } }
    const chance = S.jsdAt(touched, p, q) ?? 0
    for (const r of touched) p[r] = q[r] = seen[r] = 0
    out.push(Math.max(0, d - chance) / Math.max(1e-6, 1 - chance))
  }
  return out.length ? estimate(PCT(S.mean(out)), `Average of ${out.length} month-to-month comparisons.`) : known(null)
}

function obscurity({ dict }, t) {
  const bins = new Array(10).fill(0)
  let have = 0, sum = 0, all = 0
  for (const [a, min] of t.artists) { all += min; const p = dict.artists.rows[a].p; if (p == null) continue; have += min; sum += (100 - p) * min; bins[Math.min(9, Math.floor((100 - p) / 10))] += min }
  return { obscurityBins: bins, obscurityMean: have ? sum / have : null, obscurityKnown: all ? have / all : 0 }
}

/** How the answers change with every way of crediting artists and dividing genres. */
export function sensitivity(ctx, period) {
  const [a, b] = ctx.table.range(period.from, period.to), out = []
  for (const credit of ['split', 'first', 'full']) {
    const t = totals(ctx.table, ctx.dict, a, b, { credit }), art = [...t.artists.values()], credited = art.reduce((x, y) => x + y, 0)
    for (const method of Object.keys(ATTRIBUTIONS)) {
      if (!ctx.genres) { out.push({ credit, method, artistsEff: S.effectiveCount(art) }); continue }
      const g = attribute(t.artists, ctx.genres.of, ctx.genres.size, method), w = Array.from(g.weights), sum = w.reduce((x, y) => x + y, 0), top = w.reduce((k, v, i) => v > w[k] ? i : k, 0)
      out.push({ credit, method, entropy: S.entropy(w), genresEff: S.effectiveCount(w), genreHhi: sum ? S.hhi(w) * 1e4 : null, artistsEff: S.effectiveCount(art), artistHhi: art.length ? S.hhi(art) * 1e4 : null, top: sum ? top : null, topShare: sum ? w[top] / sum : null, inflation: t.minutes ? (sum + g.unmapped) / t.minutes : null, creditInflation: t.minutes ? credited / t.minutes : null })
    }
  }
  return out
}

/** One row per calendar month: size and variety. `per500` is the number of different artists expected in 500 plays, so busy and quiet months compare fairly. */
export function overTime(ctx, months, { credit = 'split', method = 'equal' } = {}) {
  const of = artistMinutes(ctx.table, ctx.dict, credit)
  return months.map(([key, from, to]) => {
    const [a, b] = ctx.table.range(from, to)
    if (a === b) return { key, plays: 0, minutes: 0, artistsEff: null, genresEff: null, per500: null, fresh: null }
    const t = of(a, b), g = ctx.genres && attribute(t.ids.map((x, i) => [x, t.minutes[i]]), ctx.genres.of, ctx.genres.size, method)
    let fresh = 0; for (const x of t.ids) if (ctx.first.artists[x] >= from && ctx.first.artists[x] < to) fresh++
    return { key, plays: b - a, minutes: t.all, artistsEff: S.effectiveCount(t.minutes), genresEff: g ? S.effectiveCount(g.weights) : null, per500: b - a >= 500 ? S.rarefy(t.plays, 500) : null, fresh, artists: t.ids.length }
  })
}

/**
 * Of the artists you really took to (3 or more plays in the first 30 days), how many were still being played later?
 * Only artists found long enough ago to have reached that point are counted.
 */
export function retention(ctx, period, marks = [1, 3, 6, 12, 24]) {
  const { table, dict, first } = ctx, M = 30 * DAY, end = table.n ? table.end[table.n - 1] : 0, T = dict.tracks.rows, plays = new Map()
  for (let a = 0; a < first.artists.length; a++) if (first.artists[a] >= period.from && first.artists[a] < period.to) plays.set(a, [])
  for (let i = table.find(period.from === -Infinity ? 0 : period.from); i < table.n; i++) for (const a of T[table.tr[i]].ar ?? []) plays.get(a)?.push(table.end[i])
  const kept = [...plays].filter(([a, v]) => v.filter(x => x < first.artists[a] + M).length >= 3)
  return { artists: kept.length, points: marks.map(k => { const ready = kept.filter(([a]) => first.artists[a] + (k + 1) * M <= end), still = ready.filter(([a, v]) => v.some(x => x >= first.artists[a] + k * M && x < first.artists[a] + (k + 1) * M)); return { months: k, of: ready.length, still: still.length, share: ready.length >= 10 ? still.length / ready.length : null, range: ready.length >= 10 ? S.wilson(still.length, ready.length) : null } }) }
}

/** Two periods side by side. */
export function compare(x, y) {
  const shares = w => { let s = 0; for (const v of w.values()) s += v; return new Map([...w].map(([k, v]) => [k, v / s])) }
  const moves = (p, q, n) => { const a = shares(p), b = shares(q), all = new Set([...a.keys(), ...b.keys()]); const d = [...all].map(k => [k, (b.get(k) ?? 0) - (a.get(k) ?? 0), a.get(k) ?? 0, b.get(k) ?? 0]).sort((u, v) => v[1] - u[1]); return { up: d.slice(0, n).filter(e => e[1] > 0), down: d.slice(-n).reverse().filter(e => e[1] < 0) } }
  if (!x.weights?.size || !y.weights?.size) return null
  const both = x.genreWeights && y.genreWeights
  return {
    artists: { jsd: S.jsd(x.weights, y.weights), cosine: S.cosine(x.weights, y.weights), jaccard: S.jaccard(x.weights.keys(), y.weights.keys()), moves: moves(x.weights, y.weights, 10) },
    genres: both ? { jsd: S.jsd(x.genreWeights, y.genreWeights), cosine: S.cosine(x.genreWeights, y.genreWeights), jaccard: S.jaccard(x.genreWeights.keys(), y.genreWeights.keys()), moves: moves(x.genreWeights, y.genreWeights, 10) } : null,
    metrics: Object.fromEntries(METRICS.map(({ id }) => [id, x.metrics[id]?.value != null && y.metrics[id]?.value != null ? y.metrics[id].value - x.metrics[id].value : null])),
  }
}

/** When each genre was discovered: the moment a third artist from its list was first heard. */
export function genreDiscovery(genresOf, firstArtists, N, need = 3) {
  const seen = Array.from({ length: N }, () => [])
  genresOf.forEach((l, a) => { if (l && firstArtists[a] !== Infinity) for (const g of l) seen[g].push(firstArtists[a]) })
  return Float64Array.from(seen, v => v.length >= need ? v.sort((x, y) => x - y)[need - 1] : Infinity)
}
