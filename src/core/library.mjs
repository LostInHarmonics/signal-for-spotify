import { plain } from './dict.mjs'
import { jaccard } from './stats.mjs'

/** Words that mark a different performance or mix. Two songs whose marks differ are never called the same recording. */
const MARKS = [
  ['live', /\blive\b|\bin concert\b|\bunplugged\b|\b(mtv|bbc|kexp|npr|audiotree) (session|live)/], ['remix', /\bremix\b|\brmx\b|\brework(ed)?\b|\bbootleg\b|\bflip\b|\bvip( mix)?\b|\b(club|extended|dub|original) mix\b/], ['acoustic', /\bacoustic\b|\bstripped\b|\bpiano version\b/],
  ['instrumental', /\binstrumental\b|\bkaraoke\b/], ['demo', /\bdemo\b|\brough mix\b/], ['edit', /\b(radio|single|video) (edit|version|mix)\b|\bedit\b/], ['sped', /\bsped up\b|\bnightcore\b/], ['slowed', /\bslowed\b|\breverb\b/], ['cover', /\bcover\b|\btribute\b/], ['alternate', /\balternat(e|ive) (version|take|mix)\b|\btake \d+\b|\bre-?recorded\b|\(.* version\)|- .* version$/], ['remaster', /\bremaster(ed)?\b/], ['clean', /\bclean\b/],
]
/** Title split into its core and its marks: "Song - 2011 Remaster" -> "song", {remaster}. Featured artists are dropped from the core. */
export function readTitle(title) {
  const t = plain(title), marks = new Set(MARKS.filter(([, r]) => r.test(t)).map(m => m[0]))
  const core = t.replace(/\s*[([](feat|ft|featuring|with)\.? [^)\]]*[)\]]/g, '').replace(/\s*-\s*[^-]*\b(remaster(ed)?|remix|live|version|edit|mix|demo|acoustic|instrumental|sped up|slowed)\b.*$/, '').replace(/\s*[([][^)\]]*\b(remaster(ed)?|remix|live|version|edit|mix|demo|acoustic|instrumental|sped up|slowed|unplugged)\b[^)\]]*[)\]]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  return { core: core || t, marks }
}
export const editionOf = album => { const a = plain(album); return /\b(deluxe|expanded|anniversary|special|bonus|complete|collector'?s|super deluxe)\b/.test(a) ? 'deluxe' : /\bremaster(ed)?\b/.test(a) ? 'remaster' : /\b(greatest hits|best of|collection|anthology|essential|compilation)\b/.test(a) ? 'compilation' : null }

const REMASTER_OK = new Set(['remaster'])
/**
 * Are two songs the same recording? Songs: { n, artists: [ids], d (ms), isrc, album }.
 * certain: same ISRC, the industry's id for a recording. likely: title, main artist, marks and length all agree.
 * Matching names alone never counts. The answer always carries its evidence.
 */
export function sameRecording(a, b) {
  if (a.isrc && b.isrc) { if (a.isrc.toUpperCase() === b.isrc.toUpperCase()) return { verdict: 'same', certain: true, why: [`same ISRC ${a.isrc.toUpperCase()}`] } }
  const x = readTitle(a.n), y = readTitle(b.n)
  if (x.core !== y.core || a.artists?.[0] == null || a.artists[0] !== b.artists?.[0]) return { verdict: 'different', certain: true, why: ['different title or artist'] }
  const odd = [...x.marks, ...y.marks].filter(m => x.marks.has(m) !== y.marks.has(m)), versions = odd.filter(m => !REMASTER_OK.has(m))
  if (versions.length) return { verdict: 'version', certain: false, why: [`${versions.join(', ')} version`] }
  if (odd.includes('remaster')) return { verdict: 'remaster', certain: false, why: ['one is marked as a remaster'] }
  if (a.isrc && b.isrc) return { verdict: 'version', certain: false, why: ['different ISRCs, so registered as separate recordings'] }
  if (!a.d || !b.d) return { verdict: 'unsure', certain: false, why: ['length unknown'] }
  const gap = Math.abs(a.d - b.d) / 1000
  return gap <= 2 ? { verdict: 'same', certain: false, why: ['same title, artist and version', `lengths within ${gap.toFixed(1)} s`] } : { verdict: 'version', certain: false, why: [`lengths differ by ${Math.round(gap)} s`] }
}

/** Groups of songs worth a look. Compares only songs that share an ISRC or a title and artist, so large libraries stay quick. */
export function findDuplicates(songs) {
  const groups = new Map(), put = (k, i) => { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i) }
  songs.forEach((s, i) => { if (s.isrc) put('i:' + s.isrc.toUpperCase(), i); if (s.n && s.artists?.length) put('t:' + s.artists[0] + '|' + readTitle(s.n).core, i) })
  const parent = songs.map((_, i) => i), root = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i }, pairs = []
  for (const g of groups.values()) for (let x = 0; x < g.length; x++) for (let y = x + 1; y < g.length; y++) { const r = sameRecording(songs[g[x]], songs[g[y]]); if (r.verdict === 'different') continue; pairs.push([g[x], g[y], r]); parent[root(g[x])] = root(g[y]) }
  const out = new Map()
  for (const [a, b, r] of pairs) { const k = root(a); if (!out.has(k)) out.set(k, { songs: new Set(), pairs: [] }); const o = out.get(k); o.songs.add(a); o.songs.add(b); if (!o.pairs.some(p => p[0] === a && p[1] === b)) o.pairs.push([a, b, r]) }
  return [...out.values()].map(o => ({ songs: [...o.songs], pairs: o.pairs, same: o.pairs.some(p => p[2].verdict === 'same'), certain: o.pairs.some(p => p[2].certain && p[2].verdict === 'same') })).sort((a, b) => b.certain - a.certain || b.same - a.same || b.songs.length - a.songs.length)
}

/** Songs of a group that share an ISRC, so are certainly one recording. Remixes and live versions in the same group are never included. */
export function identical(songs) { const by = new Map(); for (const s of songs) if (s.isrc) { const k = s.isrc.toUpperCase(); if (!by.has(k)) by.set(k, []); by.get(k).push(s) } return [...by.values()].filter(l => l.length > 1) }

/** Playlists that overlap. contained: how much of the smaller one is inside the larger. */
export function similarPlaylists(lists, { least = 0.5, minSize = 5 } = {}) {
  const sets = lists.map(l => new Set(l.songs)), where = new Map(), shared = new Map(), out = []
  sets.forEach((s, i) => { for (const x of s) { if (!where.has(x)) where.set(x, []); where.get(x).push(i) } })
  for (const l of where.values()) for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) { const k = l[a] * lists.length + l[b]; shared.set(k, (shared.get(k) ?? 0) + 1) }
  for (const [k, n] of shared) { const a = Math.floor(k / lists.length), b = k % lists.length, small = Math.min(sets[a].size, sets[b].size), contained = n / small; if (small >= minSize && contained >= least) out.push({ a, b, shared: n, jaccard: jaccard(sets[a], sets[b]), contained, identical: n === sets[a].size && n === sets[b].size }) }
  return out.sort((x, y) => y.identical - x.identical || y.jaccard - x.jaccard)
}

/** What changed between two saved versions of a playlist, by position-free counts, so moves and repeats are told apart. */
export function diffPlaylist(before, after) {
  const count = l => { const m = new Map(); for (const x of l) m.set(x, (m.get(x) ?? 0) + 1); return m }, a = count(before), b = count(after), added = [], removed = []
  for (const [k, n] of b) for (let i = a.get(k) ?? 0; i < n; i++) added.push(k)
  for (const [k, n] of a) for (let i = b.get(k) ?? 0; i < n; i++) removed.push(k)
  const keepA = before.filter(x => b.has(x)), keepB = after.filter(x => a.has(x))
  return { added, removed, reordered: keepA.length === keepB.length && keepA.some((x, i) => x !== keepB[i]) }
}

const DAY = 864e5
/**
 * Which songs are the same song for counting plays: same title, same version marks (a remaster counts as the original) and same main artist.
 * Spotify and stats.fm often file one song under several releases. This is only for "have I played this?"; nothing is merged.
 */
export function songGroups(songs) {
  const at = new Map(), of = new Int32Array(songs.length)
  songs.forEach((s, i) => { let k; if (s.n && s.artist) { const t = readTitle(s.n); k = `${t.core}|${[...t.marks].filter(m => m !== 'remaster').sort().join()}|${plain(s.artist)}` } else k = '#' + i; if (!at.has(k)) at.set(k, at.size); of[i] = at.get(k) })
  return { of, count: at.size }
}
/** Liked songs, playlists and history compared. stats(tr) -> { plays, last, first }; same(tr) -> a number shared by all releases of one song. */
export function libraryReview({ liked, playlists, stats, now, recentDays = 365, favoritePlays = 15, unlikedPlays = 10, everPlayed, same = x => x }) {
  const likedSet = new Set(liked.map(l => same(l.tr))), of = l => ({ ...l, ...stats(l.tr) })
  const never = liked.map(of).filter(l => !l.plays), forgotten = liked.map(of).filter(l => l.plays >= favoritePlays && now - l.last > recentDays * DAY).sort((a, b) => b.plays - a.plays)
  const unliked = everPlayed.filter(tr => !likedSet.has(same(tr))).map(tr => ({ tr, ...stats(tr) })).filter(s => s.plays >= unlikedPlays).sort((a, b) => b.plays - a.plays)
  const orphans = playlists.map((p, i) => { let last = null, played = 0; for (const tr of new Set(p.songs)) { const s = stats(tr); if (s.plays) { played++; last = Math.max(last ?? 0, s.last) } } return { i, songs: p.songs.length, played, last } }).filter(p => !p.songs || !p.last || now - p.last > recentDays * DAY)
  return { never, forgotten, unliked, orphans }
}

/** Artists stored more than once under the same name. Suggested only when their songs or albums also overlap. */
export function aliasCandidates(dict) {
  const by = new Map(), albums = new Map()
  dict.artists.rows.forEach((r, i) => { const k = plain(r.n); if (k) { if (!by.has(k)) by.set(k, []); by.get(k).push(i) } })
  const groups = [...by.values()].filter(g => g.length > 1), want = new Set(groups.flat())
  for (const t of dict.tracks.rows) for (const a of t.ar ?? []) if (want.has(a)) { if (!albums.has(a)) albums.set(a, new Set()); if (t.al != null) albums.get(a).add('al' + t.al); albums.get(a).add('t' + readTitle(t.n).core) }
  return groups.map(g => { let evidence = 0; for (let x = 0; x < g.length; x++) for (let y = x + 1; y < g.length; y++) for (const k of albums.get(g[x]) ?? []) if (albums.get(g[y])?.has(k)) evidence++; return { artists: g, evidence } }).filter(g => g.evidence > 0).sort((a, b) => b.evidence - a.evidence)
}
