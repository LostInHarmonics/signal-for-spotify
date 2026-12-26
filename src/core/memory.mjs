import { totals, sessions, topOf } from './aggregate.mjs'
import { attribute } from './genres.mjs'
import { rng } from './rng.mjs'
import { FLAG } from './events.mjs'
import { daily } from './dna.mjs'

/** Rebuilds what a day, month or year sounded like, from plays on record only. */
export function recall(ctx, period, { liked = null } = {}) {
  const { table, dict, clock, first, genres } = ctx, [a, b] = table.range(period.from, period.to), t = totals(table, dict, a, b), on = x => x >= period.from && x < period.to
  if (!t.plays) return { plays: 0, inRange: table.n > 0 && period.to > table.end[0] && period.from <= table.end[table.n - 1] }
  const from = Math.max(period.from, table.end[0]), to = Math.min(period.to, table.end[table.n - 1] + 1), hours = new Array(24).fill(0)
  for (let i = a; i < b; i++) hours[clock.hour(table.end[i])] += table.ms[i] / 6e4
  const g = genres && attribute(t.artists, genres.of, genres.size), fresh = [...t.artistPlays].filter(([x]) => on(first.artists[x])).map(([x, n]) => [x, n, first.artists[x]]).sort((x, y) => y[1] - x[1])
  const repeated = topOf(new Map([...t.tracks.keys()].map(k => [k, t.trackPlays[k]])), 40).filter(x => x[1] > 1)
  return {
    plays: t.plays, minutes: t.minutes, unknownLength: t.unknown, songs: t.tracks.size, artists: t.artists.size,
    topSongs: topOf(t.tracks, 30).map(([k, min]) => [k, min, t.trackPlays[k]]), topArtists: topOf(t.artists, 30).map(([k, min]) => [k, min, t.artistPlays.get(k)]), topAlbums: topOf(t.albums, 24).map(([k, min]) => [k, min, t.albumPlays.get(k)]),
    genres: g ? topOf(new Map(Array.from(g.weights, (v, k) => [k, v]).filter(x => x[1] > 0)), 20) : [], genreShare: g?.share ?? null, newArtists: fresh.slice(0, 30), newArtistCount: fresh.length, repeated,
    liked: liked ? liked.filter(l => l.at != null && on(l.at)).sort((x, y) => x.at - y.at) : null, sessions: sessions(table, a, b).map(s => [s.start, s.end, s.b - s.a, Math.round(s.ms / 6e4)]), days: daily(ctx, a, b, from, to), hours,
  }
}

/** The plays themselves, in order, for replaying a period. Songs without a Spotify id can't be played and are counted. */
export function replayQueue({ table, dict }, period, { mode = 'exact', limit = 200, seed = 1, minMs = 30000 } = {}) {
  const [a, b] = table.range(period.from, period.to), rows = []
  let missing = 0
  for (let i = a; i < b; i++) { if (!(table.fl[i] & FLAG.noLength) && table.ms[i] < minMs) continue; const id = dict.tracks.rows[table.tr[i]].s?.[0]; id ? rows.push([table.tr[i], id]) : missing++ }
  if (mode === 'exact') return { songs: rows.slice(0, limit).map(x => x[0]), missing, total: rows.length }
  const count = new Map(); for (const [t] of rows) count.set(t, (count.get(t) ?? 0) + 1)
  if (mode === 'top') return { songs: topOf(count, limit).map(x => x[0]), missing, total: count.size }
  const r = rng(seed), keys = [...count.keys()], w = keys.map(k => count.get(k)), songs = []      // 'mix': likelier the more you played it, no repeats
  while (songs.length < limit && songs.length < keys.length) { const i = r.weighted(w); songs.push(keys[i]); w[i] = 0 }
  return { songs, missing, total: count.size }
}
