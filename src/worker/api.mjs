import { SigError } from '../core/errors.mjs'
import { periodStats, sensitivity, overTime, retention, compare, daily } from '../core/dna.mjs'
import { totals, topOf, artistMinutes } from '../core/aggregate.mjs'
import { detectEras, describeEra } from '../core/eras.mjs'
import { recall, replayQueue } from '../core/memory.mjs'
import * as X from '../core/explore.mjs'
import * as D from '../core/discover.mjs'
import * as L from '../core/library.mjs'
import * as H from '../core/harmony.mjs'
import * as G from '../core/graph.mjs'
import { ATTRIBUTIONS, attribute } from '../core/genres.mjs'
import { exportBackup, restoreBackup } from '../core/backup.mjs'
import { reportJson, reportCsv, reportHtml, csv, parseCsv } from '../core/report.mjs'
import { checkIntegrity } from '../core/diag.mjs'
import { checkStatistics } from '../core/consistency.mjs'
import { plain } from '../core/dict.mjs'
import { DAY, dayName } from '../core/time.mjs'
import { migrate } from '../core/store.mjs'
import { MIGRATIONS } from '../core/engine.mjs'
import { SoundMap, rankBy, groupBy, compareMasters, RANKS } from '../core/sound.mjs'
import { heat } from '../core/heat.mjs'
import * as W from '../core/habits.mjs'
import { fingerprint, sinceThen } from '../core/fingerprint.mjs'
import { parseAsk, runAsk } from '../core/ask.mjs'
import { artistOf, albumOf, songOf, genreOf } from './names.mjs'

const uriId = u => /^spotify:track:(\w{22})$/.exec(u ?? '')?.[1] ?? null
const need = (ok, code, text) => { if (!ok) throw new SigError(code, text) }

/** Everything the pages can ask for. Each method takes one object and returns plain data with names filled in. */
export function createApi(engine, { emit = () => {}, reopen } = {}) {
  const e = engine, dict = () => e.dict, rows = () => e.dict.tracks.rows, ctx = () => e.context(), nowMs = () => e.now()
  const artist = i => artistOf(dict(), i), song = i => songOf(dict(), i), album = i => albumOf(dict(), i)
  const period = p => { const r = e.period(p); return { ...r, from: Number.isFinite(r.from) ? r.from : null, to: Number.isFinite(r.to) ? r.to : null } }, span = p => e.period(p)
  const months = () => { const { table } = e, out = []; if (!table.n) return out; const a = new Date(table.end[0]), end = table.end[table.n - 1]; for (let y = a.getFullYear(), m = a.getMonth(); ; m++) { const from = new Date(y, m, 1).getTime(); if (from > end) break; const d = new Date(from); out.push([`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, from, new Date(y, m + 1, 1).getTime()]) } return out }
  const key = o => JSON.stringify(o ?? {})
  const facts = () => e.once('songFacts', () => D.songFacts(e.table, rows().length))
  const totalsFor = (p, credit = 'split') => e.cached(`totals|${key(p)}|${credit}`, () => { const s = span(p), [a, b] = e.table.range(s.from, s.to); return totals(e.table, e.dict, a, b, { credit }) })
  const lifetime = { kind: 'lifetime' }
  const genresOrStop = async () => { const c = await ctx(); need(c.genres, 'no_genres', 'The genre map isn’t loaded yet. Open the Genre map once and run its scan.'); return c }
  const tableFor = (c, p = lifetime) => e.cached(`genreTable|${key(p)}`, () => X.genreTable(c, totalsFor(p)))
  const nearOf = c => e.once('genreNear', () => X.genreNeighbours(c.genres.nbr))
  const stats = (c, p, { credit = 'split', method = 'equal' } = {}) => e.cached(`dna|${key(p)}|${credit}|${method}`, () => periodStats(c, span(p), { credit, method }))
  const names = (c, top) => ({ artists: top.artists.map(([i, min, plays]) => ({ ...artist(i), min, plays })), songs: top.songs.map(([i, min, plays]) => ({ ...song(i), min, plays })), albums: top.albums.map(([i, min, plays]) => ({ ...album(i), min, plays })), genres: top.genres.map(([i, min]) => ({ ...genreOf(c.genres, i), min })) })
  const lean = ({ weights, genreWeights, top, ...s }) => s

  const api = {
    // ---------- data
    async status() { const fm = await e.store.get('meta', 'source:statsfm'); return { rev: e.rev, plays: e.table.n, first: e.table.n ? e.table.end[0] : null, last: e.table.n ? e.table.end[e.table.n - 1] : null, songs: rows().length, jobs: await e.jobs.list(), genres: !!(await e.loadGenres()), statsfm: fm ?? null, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, schema: await e.store.get('meta', 'schema') } },
    completeness: () => e.completeness(),
    async sync({ user, full = false }) {
      need(user, 'no_user', 'Add your stats.fm name first')
      const cut = (await e.jobs.list()).find(j => j.type === 'history' && ['interrupted', 'failed', 'paused'].includes(j.state) && j.params.user === user)
      if (cut && !full) return e.jobs.resume(cut.id)
      const fm = await e.store.get('meta', 'source:statsfm')
      let last = null
      if (!full && fm) for (let i = e.table.n - 1; i >= 0; i--) if (e.table.src[i] & 1) { last = e.table.end[i]; break }
      return e.jobs.start('history', { user, ...(last ? { since: last - 2 * DAY } : {}) })
    },
    details: () => e.jobs.start('details'),
    jobs: () => e.jobs.list(),
    pause: ({ id }) => e.jobs.pause(id), resume: ({ id }) => e.jobs.resume(id), cancel: ({ id }) => e.jobs.cancel(id), wait: ({ id }) => e.jobs.wait(id),
    importFiles: ({ files }) => e.importFiles(files),
    addLog: ({ plays }) => e.addLog(plays),
    setGenres: ({ rows: r, stamp }) => e.setGenres(r, stamp),
    async genresStamp() { return (await e.store.get('genres', 'meta'))?.stamp ?? null },
    backup: () => exportBackup(e.store),
    async restore({ bytes }) { await e.store.batch([{ store: 'backup', key: 'before-restore', value: { at: nowMs(), bytes: await exportBackup(e.store) } }]); const head = await restoreBackup(e.store, bytes); await migrate(e.store, MIGRATIONS); await reopen?.(); return head },
    async undoRestore() { const b = await e.store.get('backup', 'before-restore'); need(b?.bytes, 'nothing', 'There is no safety copy to go back to'); await restoreBackup(e.store, b.bytes); await migrate(e.store, MIGRATIONS); await reopen?.(); return true },
    async getUser({ key: k }) { return (await e.store.get('user', k)) ?? null },
    async setUser({ key: k, value }) { await e.store.batch([value === null ? { store: 'user', key: k, del: true } : { store: 'user', key: k, value }]); return true },
    async listUser({ prefix }) { return e.store.entries('user', prefix) },

    /** Finds artists, songs, albums and genres by name, best and most played first. */
    async search({ q, limit = 8, kinds = ['artist', 'song', 'album', 'genre'] }) {
      const t = plain(q), out = []
      if (!t) return out
      const f = facts(), tot = totalsFor(lifetime), rate = n => n === t ? 3 : n.startsWith(t) ? 2 : n.includes(' ' + t) ? 1.5 : n.includes(t) ? 1 : 0, best = (list, kind, make) => list.sort((a, b) => b[0] - a[0]).slice(0, limit).forEach(([s, i]) => out.push({ kind, score: s, ...make(i) }))
      if (kinds.includes('artist')) { const l = []; dict().artists.rows.forEach((r, i) => { const s = r.n && rate(plain(r.n)); if (s) l.push([s * 10 + Math.log1p(tot.artistPlays.get(i) ?? 0), i]) }); best(l, 'artist', i => ({ ...artist(i), plays: tot.artistPlays.get(i) ?? 0 })) }
      if (kinds.includes('song')) { const l = []; rows().forEach((r, i) => { const s = r.n && rate(plain(r.n)); if (s) l.push([s * 10 + Math.log1p(f.plays[i]), i]) }); best(l, 'song', i => ({ ...song(i), plays: f.plays[i] })) }
      if (kinds.includes('album')) { const l = []; dict().albums.rows.forEach((r, i) => { const s = r.n && rate(plain(r.n)); if (s) l.push([s * 10 + Math.log1p(tot.albumPlays.get(i) ?? 0), i]) }); best(l, 'album', i => ({ ...album(i), plays: tot.albumPlays.get(i) ?? 0 })) }
      if (kinds.includes('genre')) { const c = await ctx(), l = []; c.genres?.meta.forEach((m, i) => { const s = rate(m[0]); if (s) l.push([s * 10 + (1 - (m[9] ?? 6291) / 6291) * 5, i]) }); if (c.genres) best(l, 'genre', i => genreOf(c.genres, i)) }
      return out.sort((a, b) => b.score - a.score)
    },

    // ---------- Musical DNA
    async dna({ period: p = lifetime, credit, method }) { const c = await ctx(), s = stats(c, p, { credit, method }); return { period: period(p), stats: lean(s), top: s.top ? names(c, s.top) : null } },
    async compare({ a, b, credit, method }) { const c = await ctx(), x = stats(c, a, { credit, method }), y = stats(c, b, { credit, method }), r = compare(x, y); if (!r) return { a: period(a), b: period(b), empty: true }; const nm = (l, f) => l.map(([i, d, p, q]) => ({ ...f(i), change: d, before: p, after: q })); return { a: period(a), b: period(b), aStats: lean(x), bStats: lean(y), ...r, artists: { ...r.artists, moves: { up: nm(r.artists.moves.up, artist), down: nm(r.artists.moves.down, artist) } }, genres: r.genres && { ...r.genres, moves: { up: nm(r.genres.moves.up, i => genreOf(c.genres, i)), down: nm(r.genres.moves.down, i => genreOf(c.genres, i)) } } } },
    async sensitivity({ period: p = lifetime }) { const c = await ctx(); return e.cached(`sensitivity|${key(p)}`, () => sensitivity(c, span(p))).map(x => ({ ...x, top: x.top == null ? null : c.genres.meta[x.top][0] })) },
    async series({ credit, method } = {}) { const c = await ctx(); return e.cached(`series|${credit ?? 'split'}|${method ?? 'equal'}`, () => overTime(c, months(), { credit, method })) },
    async retention({ period: p = lifetime }) { const c = await ctx(); return e.cached(`retention|${key(p)}`, () => retention(c, span(p))) },
    /** Share of each month's minutes for the biggest genres or artists, for the river. */
    async river({ kind = 'genre', top = 12, step = 1 }) {
      const c = kind === 'genre' ? await genresOrStop() : await ctx()
      return e.cached(`river|${kind}|${top}|${step}`, () => {
        const list = months(), wins = []; for (let i = 0; i < list.length; i += step) wins.push([list[i][0], list[i][1], list[Math.min(list.length - 1, i + step - 1)][2]])
        const of = artistMinutes(e.table, e.dict), w = wins.map(([, a, b]) => { const t = of(...e.table.range(a, b)), mine = t.ids.map((x, i) => [x, t.minutes[i]]); return kind === 'genre' ? new Map(Array.from(attribute(mine, c.genres.of, c.genres.size).weights, (v, k) => [k, v]).filter(q => q[1] > 0)) : new Map(mine) }), sum = new Map()
        for (const m of w) for (const [k, v] of m) sum.set(k, (sum.get(k) ?? 0) + v)
        const keys = topOf(sum, top).map(x => x[0])
        return { months: wins.map(x => x[0]), bands: keys.map(k => ({ ...(kind === 'genre' ? genreOf(c.genres, k) : artist(k)), values: w.map(m => m.get(k) ?? 0) })), rest: w.map(m => { let s = 0; for (const [k, v] of m) if (!keys.includes(k)) s += v; return s }) }
      })
    },
    /** Minutes per month for your biggest artists, for the timeline: when each one came, stayed and went. */
    lifelines({ top = 40, order = 'first' } = {}) {
      return e.cached(`lifelines|${top}`, () => { const list = months(), t = totalsFor(lifetime), keep = topOf(t.artists, top).map(x => x[0]), at = new Map(keep.map((a, i) => [a, i])), out = keep.map(a => ({ ...artist(a), min: t.artists.get(a), first: e.first.artists[a], last: 0, values: new Float32Array(list.length) })); let m = 0; for (let i = 0; i < e.table.n; i++) { while (e.table.end[i] >= list[m][2]) m++; const ar = rows()[e.table.tr[i]].ar; for (const a of ar ?? []) { const k = at.get(a); if (k !== undefined) { out[k].values[m] += e.table.ms[i] / 6e4 / ar.length; out[k].last = e.table.end[i] } } } return { months: list.map(x => x[0]), artists: out.sort((a, b) => a.first - b.first) } })
    },
    calendar() { return e.cached('calendar', () => { const { table } = e; if (!table.n) return null; const d = daily({ table, clock: e.clock }, 0, table.n, table.end[0], table.end[table.n - 1] + 1); return { first: dayName(d[0][0]), minutes: Float32Array.from(d, x => x[1]), plays: Uint16Array.from(d, x => x[2]) } }) },
    async report({ period: p = lifetime, format, credit = 'split', method = 'equal' }) {
      const c = await ctx(), s = stats(c, p, { credit, method }), k = await e.completeness()
      need(s.plays, 'empty', 'There is nothing to export for this period')
      const r = { period: period(p), stats: lean(s), top: names(c, s.top), method: `Minutes of songs with several artists: ${{ split: 'shared equally between them', first: 'given to the main artist', full: 'given to each of them in full' }[credit]}. Genres: ${ATTRIBUTIONS[method].name.toLowerCase()}. ${ATTRIBUTIONS[method].why} Ranges show how much a number moves when whole days are drawn again at random (5% to 95%).`,
        gaps: `${k.plays.toLocaleString('en')} plays on record. ${k.known.artistGenres === null ? 'Genres were not available.' : `Genres are known for ${Math.round(k.known.artistGenres * 100)}% of artists.`} ${k.statsfm ? 'stats.fm only reports plays of 30 seconds or more.' : ''} Popularity is Spotify’s score today.` }
      return format === 'csv' ? reportCsv(r) : format === 'html' ? reportHtml(r) : reportJson(r)
    },

    // ---------- Memory Mode
    async recall({ period: p }) {
      const c = await ctx(), liked = await e.store.get('user', 'liked'), r = e.cached(`recall|${key(p)}`, () => recall(c, span(p), { liked: liked?.songs ?? null }))
      if (!r.plays) return { period: period(p), ...r }
      const s = stats(c, p, {})
      return { period: period(p), ...r, topSongs: r.topSongs.map(([i, min, plays]) => ({ ...song(i), min, plays })), topArtists: r.topArtists.map(([i, min, plays]) => ({ ...artist(i), min, plays })), topAlbums: r.topAlbums.map(([i, min, plays]) => ({ ...album(i), min, plays })), genres: r.genres.map(([i, min]) => ({ ...genreOf(c.genres, i), min })), newArtists: r.newArtists.map(([i, plays, at]) => ({ ...artist(i), plays, at })), repeated: r.repeated.map(([i, plays]) => ({ ...song(i), plays })), liked: r.liked?.map(l => ({ ...song(l.tr), at: l.at })) ?? null, metrics: s.metrics }
    },
    async replay({ period: p, mode, limit, seed }) { const c = await ctx(), q = replayQueue(c, span(p), { mode, limit, seed }); return { ...q, songs: q.songs.map(song) } },
    async eras({ size = 28 } = {}) {
      const c = await ctx(), r = e.cached(`eras|${size}`, () => { const d = detectEras(c, { size }), seen = new Map(); return { ...d, eras: d.eras.map((x, i) => ({ ...x, about: describeEra(c, x, d.eras[i - 1], seen) })) } }), saved = new Map(await e.store.entries('user', 'era:'))
      return { ...r, eras: r.eras.map(x => { const id = 'era:' + dayName(e.clock.day(x.from)), about = { ...x.about, artists: x.about.artists.map(([i, s]) => ({ ...artist(i), share: s })), genres: x.about.genres.map(([i, s]) => ({ ...genreOf(c.genres, i), share: s })) }; return { ...x, id, about, auto: [about.genres[0]?.n, about.artists[0]?.n].filter(Boolean).join(' · ') || 'Unnamed', mine: closest(saved, id) } }) }
    },
    async saveEra({ id, value }) { await e.store.batch([value ? { store: 'user', key: id, value } : { store: 'user', key: id, del: true }]); return true },

    // ---------- fingerprint: made when asked, then kept, so opening the page needs no work and earlier ones stay readable
    async makeFingerprint() {
      need(e.table.n, 'no_history', 'There is no listening history yet. Import it under Listening data first.')
      const c = await genresOrStop(), f = await e.time('fingerprint', () => fingerprint(c, totalsFor(lifetime), tableFor(c), { now: nowMs() })), old = await e.store.entries('user', 'fingerprint:'), last = old.at(-1)?.[1]; f.since = sinceThen(f, last, c.genres.meta)
      await e.store.batch([{ store: 'user', key: 'fingerprint:' + new Date(f.made).toISOString(), value: f }, ...old.slice(0, Math.max(0, old.length - 11)).map(([key]) => ({ store: 'user', key, del: true }))]); return f
    },
    /** Every kept fingerprint, oldest first. */
    async fingerprints() { return (await e.store.entries('user', 'fingerprint:')).map(x => x[1]) },

    // ---------- genres
    async genres({ period: p = lifetime, least }) {
      const c = await genresOrStop(), t = e.cached(`genreTable|${key(p)}|${least ?? 2}`, () => X.genreTable(c, totalsFor(p), { least })), col = f => Float32Array.from(t.rows, r => f(r) ?? NaN)
      return { period: period(p), typical: t.typical, slugs: c.genres.meta.map(m => m[7]), known: col(r => r.known), size: col(r => r.size), min: col(r => r.min), plays: col(r => r.plays), eff: col(r => r.artistsEff), hhi: col(r => r.hhi), fair: col(r => r.fair), obscurity: col(r => r.obscurity), found: Float64Array.from(t.rows, r => r.found ?? NaN) }
    },
    /** How close every other genre is to one, 0-1, by walking the likeness network. Distant or unconnected genres are left out. */
    async genreLike({ slug }) { const c = await genresOrStop(), g = c.genres.meta.findIndex(m => m[7] === slug); need(g >= 0, 'unknown_genre', 'That genre isn’t on the map'); return [...G.distances(nearOf(c), g)].map(([h, d]) => [c.genres.meta[h][7], Math.exp(-d / 1.6)]).filter(x => x[1] > 0.02) },
    async genreMeta() { return (await genresOrStop()).genres.meta },
    async genre({ slug, period: p = lifetime }) {
      const c = await genresOrStop(), g = c.genres.meta.findIndex(m => m[7] === slug); need(g >= 0, 'unknown_genre', 'That genre isn’t on the map')
      const t = totalsFor(p), r = tableFor(c, p).rows[g], mine = []; c.genres.of.forEach((l, a) => { if (l?.includes(g) && t.artistPlays.get(a)) mine.push([a, t.artists.get(a) ?? 0]) }); mine.sort((a, b) => b[1] - a[1])
      const top = new Set(mine.slice(0, 200).map(x => x[0])), songs = [...t.tracks].filter(([k]) => rows()[k].ar?.some(a => top.has(a))).sort((a, b) => b[1] - a[1]).slice(0, 12)
      return { ...genreOf(c.genres, g), ...r, w: undefined, topArtists: mine.slice(0, 15).map(([i, min]) => ({ ...artist(i), min, plays: t.artistPlays.get(i), first: c.first.artists[i] })), topSongs: songs.map(([i, min]) => ({ ...song(i), min, plays: t.trackPlays[i] })), near: c.genres.nbr.get(g).slice(0, 10).map(([h, s, n]) => ({ ...genreOf(c.genres, h), like: s, shared: n, known: tableFor(c, p).rows[h].share })) }
    },
    async genreIdeas({ what, options = {} }) {
      const c = await genresOrStop(), t = tableFor(c), G1 = i => genreOf(c.genres, i)
      if (what === 'blind') return X.blindSpots(c, t, options).map(x => ({ ...G1(x.g), ...x, near: x.near.map(G1) }))
      if (what === 'related') return X.relatedGenres(c, t, options).map(x => ({ ...G1(x.g), score: x.score, via: x.via.map(G1) }))
      if (what === 'roulette') return X.roulette(c, t, options).map(x => ({ ...G1(x.g), near: x.near }))
      if (what === 'iceberg') { const b = X.iceberg(c, totalsFor(lifetime), options); return { ...b, levels: b.levels.map(l => ({ ...l, artists: l.artists.map(([i, min, p]) => ({ ...artist(i), min, p })) })) } }
      if (what === 'dig') { const a = X.archaeology(c, t, tableFor(c, { kind: '365d' }), options), f = x => ({ ...G1(x.g), ...x }); return { met: a.met.map(f), left: a.left.map(f) } }
      if (what === 'progress') return X.progression(c.genreFirst, months())
      if (what === 'outward') return D.outward(c, t, options).map(x => ({ ...G1(x.g), near: x.near }))
      throw new SigError('unknown', `No idea list called ${what}`)
    },
    /** from/to: { kind: 'artist'|'song'|'genre', i }. Every hop names the artists both genres share. */
    async path({ from, to, avoid = [] }) {
      const c = await genresOrStop(), list = x => x.kind === 'genre' ? [x.i] : c.genres.of[x.kind === 'song' ? rows()[x.i].ar?.[0] : x.i] ?? [], a = list(from), b = list(to), label = x => x.kind === 'genre' ? genreOf(c.genres, x.i) : x.kind === 'song' ? song(x.i) : artist(x.i)
      need(a.length && b.length, 'no_genre', `${label(a.length ? to : from).n} isn’t on any genre list, so there is no path to follow.`)
      const r = X.genrePath(nearOf(c), a, b, { avoid }); if (!r) return { found: false }
      const t = totalsFor(lifetime), hops = r.path.map((g, k) => ({ ...genreOf(c.genres, g), song: pathSong(c, g, t), link: k ? link(c, r.path[k - 1], g, t) : null }))
      return { found: true, from: { kind: from.kind, ...label(from) }, to: { kind: to.kind, ...label(to) }, hops, cost: r.cost }
    },
    async blackHole({ from, steps, seed }) {
      const c = await genresOrStop(), g = from.kind === 'genre' ? from.i : c.genres.of[from.kind === 'song' ? rows()[from.i].ar?.[0] : from.i]?.[0]; need(g != null, 'no_genre', 'That isn’t on any genre list, so there is nowhere to start.')
      const t = totalsFor(lifetime), seen = new Set(), b = X.blackHole(nearOf(c), g, { steps, seed, accept: h => { const who = c.genres.meta[h][6]?.split(' "')[0]; return !!c.genres.meta[h][5] && !seen.has(who) } })
      return b.map((x, k) => { seen.add(c.genres.meta[x.g][6]?.split(' "')[0]); return { ...genreOf(c.genres, x.g), far: x.far, jump: !!x.jump, song: pathSong(c, x.g, t, true), link: k && !x.jump ? link(c, b[k - 1].g, x.g, t) : null } })
    },

    // ---------- library: what the page read from Spotify, linked to the history
    async libraryPut({ playlists, liked }) {
      const link1 = s => { const id = uriId(s.uri); if (!id) return null; let t = dict().tracks.bySpotify.get(id); if (t === undefined) { const ar = (s.artists ?? []).map(a => dict().artists.upsert({ s: [a.uri.split(':')[2]], n: a.name })); t = dict().tracks.upsert({ s: [id], n: s.name, ar: ar.length ? ar : null, al: s.album ? dict().albums.upsert({ s: [s.album.uri.split(':')[2]], n: s.album.name }) : null, d: s.duration ?? null }) } return t }
      const at = nowMs(), ops = [], songs = liked.map(l => ({ tr: link1(l), at: l.addedAt ?? null })).filter(l => l.tr !== null); let changed = 0
      for (const p of playlists) {
        const k = 'list:' + p.uri, old = await e.store.get('user', k), now = { uri: p.uri, name: p.name, owner: !!p.owned, songs: p.songs.map(s => link1(s)).filter(t => t !== null), gone: p.songs.filter(s => s.playable === false).map(link1).filter(t => t !== null), local: p.songs.filter(s => /^spotify:local/.test(s.uri)).length, rev: p.rev ?? null, at }, was = old?.versions?.at(-1)
        const d = was ? L.diffPlaylist(was.songs, now.songs) : null, same = d && !d.added.length && !d.removed.length && !d.reordered && was.name === p.name
        if (!same) changed++
        const versions = same ? old.versions : [...(old?.versions ?? []), { at, name: p.name, songs: now.songs }].slice(-30)
        ops.push({ store: 'user', key: k, value: { ...now, versions } })
      }
      const have = new Set(playlists.map(p => 'list:' + p.uri)); for (const [k, v] of await e.store.entries('user', 'list:')) if (!have.has(k) && !v.deleted) ops.push({ store: 'user', key: k, value: { ...v, deleted: at } })
      await e.store.batch([...ops, { store: 'user', key: 'liked', value: { at, songs } }, { store: 'meta', key: 'source:library', value: { at, playlists: playlists.length, liked: songs.length } }, ...dict().ops()]); e.commit()
      return { playlists: playlists.length, changed, liked: songs.length }
    },
    async library({ recentDays = 365 } = {}) {
      const liked = await e.store.get('user', 'liked'), lists = (await e.store.entries('user', 'list:')).map(x => x[1]).filter(l => !l.deleted); if (!liked) return null
      const f = facts(), g = e.once('songGroups', () => { const s = L.songGroups(rows().map(r => ({ n: r.n, artist: r.ar?.length ? dict().artists.rows[r.ar[0]].n : r.an }))), plays = new Uint32Array(s.count), last = new Float64Array(s.count), best = new Int32Array(s.count).fill(-1); for (let t = 0; t < f.plays.length; t++) { if (!f.plays[t]) continue; const k = s.of[t]; plays[k] += f.plays[t]; last[k] = Math.max(last[k], f.last[t]); if (best[k] < 0 || f.plays[t] > f.plays[best[k]]) best[k] = t } return { of: s.of, plays, last, best } }), st = t => { const k = g.of[t]; return { plays: g.plays[k], last: g.plays[k] ? g.last[k] : null } }, ever = Array.from(g.best).filter(t => t >= 0)
      const r = L.libraryReview({ liked: liked.songs, playlists: lists, stats: st, now: nowMs(), recentDays, everPlayed: ever, same: t => g.of[t] }), full = x => ({ ...song(x.tr), plays: x.plays, last: x.last, at: x.at ?? null })
      return { at: liked.at, liked: liked.songs.length, lists: lists.map(l => ({ uri: l.uri, name: l.name, songs: l.songs.length, versions: l.versions.length, gone: l.gone.length, local: l.local, owner: l.owner })), neverCount: r.never.length, never: r.never.slice(0, 300).map(full), forgotten: r.forgotten.slice(0, 200).map(full), unlikedCount: r.unliked.length, unliked: r.unliked.slice(0, 200).map(full), orphans: r.orphans.map(o => ({ ...o, uri: lists[o.i].uri, name: lists[o.i].name })), similar: L.similarPlaylists(lists).slice(0, 60).map(s => ({ ...s, a: lists[s.a].name, b: lists[s.b].name, aUri: lists[s.a].uri, bUri: lists[s.b].uri })), goneCount: lists.reduce((s, l) => s + l.gone.length, 0), gone: lists.flatMap(l => l.gone.map(t => ({ ...song(t), list: l.name, plays: f.plays[t] }))).slice(0, 300) }
    },
    async duplicates({ where = 'liked' }) {
      const liked = await e.store.get('user', 'liked'), isrc = new Map(await e.store.entries('derived', 'isrc:').then(l => l.map(([k, v]) => [k.slice(5), v]))), pick = where === 'liked' ? liked?.songs.map(l => l.tr) ?? [] : (await e.store.get('user', 'list:' + where))?.songs ?? [], f = facts()
      const list = [...new Set(pick)].map(t => { const r = rows()[t]; return { t, n: r.n, artists: r.ar, d: r.d, isrc: isrc.get(r.s?.[0]) || null, album: dict().albums.rows[r.al]?.n } }), seen = new Map(); for (const t of pick) seen.set(t, (seen.get(t) ?? 0) + 1)
      const found = L.findDuplicates(list)
      return { checked: list.length, withIsrc: list.filter(x => x.isrc).length, twice: [...seen].filter(x => x[1] > 1).map(([t, n]) => ({ ...song(t), times: n })), total: found.length, same: found.filter(x => x.same).length, groups: found.slice(0, 200).map(g => ({ same: g.same, certain: g.certain, songs: g.songs.map(i => ({ ...song(list[i].t), plays: f.plays[list[i].t], isrc: list[i].isrc, edition: L.editionOf(list[i].album) })), pairs: g.pairs.map(([a, b, r]) => ({ a: g.songs.indexOf(a), b: g.songs.indexOf(b), ...r })) })) }
    },
    async putIsrc({ found }) { await e.store.batch(found.map(([id, v]) => ({ store: 'derived', key: 'isrc:' + id, value: v }))); return found.length },
    async listVersions({ uri }) { const l = await e.store.get('user', 'list:' + uri); return l && { name: l.name, versions: l.versions.map((v, i) => { const d = i ? L.diffPlaylist(l.versions[i - 1].songs, v.songs) : null; return { at: v.at, name: v.name, count: v.songs.length, added: d?.added.map(song) ?? null, removed: d?.removed.map(song) ?? null, reordered: d?.reordered ?? false } }) } },
    async aliases() { return L.aliasCandidates(dict()).slice(0, 100).map(g => ({ evidence: g.evidence, artists: g.artists.map(i => ({ ...artist(i), plays: totalsFor(lifetime).artistPlays.get(i) ?? 0 })) })) },
    /** Other releases of a song you know, for replacing one that can't be played any more. */
    async replacements({ i }) { const r = rows()[i], c = L.readTitle(r.n), f = facts(); return rows().map((x, k) => [x, k]).filter(([x, k]) => k !== i && x.s?.length && x.ar?.[0] === r.ar?.[0] && L.readTitle(x.n).core === c.core).map(([x, k]) => ({ ...song(k), plays: f.plays[k], ...L.sameRecording({ n: r.n, artists: r.ar, d: r.d }, { n: x.n, artists: x.ar, d: x.d }) })).sort((a, b) => (b.verdict === 'same') - (a.verdict === 'same') || b.plays - a.plays).slice(0, 8) },

    // ---------- DJ
    async putAudio({ found }) { await e.store.batch(found.map(([id, v]) => ({ store: 'derived', key: 'audio:' + id, value: v }))); audioCache = null; return found.length },
    async pool({ source, period: p, limit = 300, seed = 1 }) {
      const f = facts(); let l
      if (source === 'liked') l = (await e.store.get('user', 'liked'))?.songs.map(x => x.tr) ?? []
      else if (source?.startsWith('spotify:playlist')) l = (await e.store.get('user', 'list:' + source))?.songs ?? []
      else if (source === 'comfort') l = D.comfort(f, { now: nowMs(), limit, seed }).map(x => x.t)
      else { const t = totalsFor(p ?? lifetime); l = topOf(t.tracks, limit * 2).map(x => x[0]) }
      return djSongs([...new Set(l)].filter(t => rows()[t].s?.length).slice(0, limit))
    },
    /** Average sound of a period, weighted by minutes, from the songs Spotify has measured. `missing` lists the biggest songs not looked up yet. */
    async sound({ period: p = lifetime, limit = 400 }) {
      const t = totalsFor(p), a = await audio(), KEYS = ['energy', 'dance', 'valence', 'acoustic', 'instrumental', 'live', 'speech', 'bpm', 'loud'], sum = Object.fromEntries(KEYS.map(k => [k, 0])), missing = []; let have = 0, all = 0, none = 0, major = 0, keyed = 0
      for (const [k, min] of topOf(t.tracks, t.tracks.size)) { all += min; const id = rows()[k].s?.[0]; if (!id) { none += min; continue } const x = a.get(id); if (x === undefined) { if (missing.length < limit) missing.push(id); continue } if (x === null) { none += min; continue } have += min; for (const q of KEYS) sum[q] += (x[q] ?? 0) * min; if (x.key !== null) { keyed += min; if (x.mode) major += min } }
      return { known: all ? have / all : null, unavailable: all ? none / all : null, missing, values: have ? Object.fromEntries(KEYS.map(k => [k, sum[k] / have])) : null, major: keyed ? major / keyed : null }
    },
    /** Songs from your history without a Spotify link, most played first, leaving out ones already searched for. */
    unlinked({ period: p = lifetime, limit = 500 }) { const t = totalsFor(p); let left = 0; const l = []; for (const [k] of [...t.tracks].map(([i]) => [i, t.trackPlays[i]]).sort((a, b) => b[1] - a[1])) { const r = rows()[k]; if (r.s?.length || r.ls || !r.n) continue; left++; if (l.length < limit) l.push({ ...song(k), plays: t.trackPlays[k] }) } return { left, songs: l } },
    /** Is a search result the same song? Title, version marks and artist must agree; the length is checked by the caller. */
    sameSong({ i, found }) { const r = rows()[i], a = L.readTitle(r.n), who = (r.ar ?? []).map(x => plain(dict().artists.rows[x].n)); return found.filter(f => { const b = L.readTitle(f.n); return a.core === b.core && a.marks.size === b.marks.size && [...a.marks].every(m => b.marks.has(m)) && f.a.some(n => who.includes(plain(n))) }).map(f => f.id) },
    /** ls: 1 linked by search, 2 searched without a safe match. */
    async putLinks({ found }) { for (const [i, id] of found) dict().tracks.fill(i, id ? { s: [id], ls: 1 } : { ls: 2 }); await e.store.batch(dict().ops()); e.commit(); return found.filter(x => x[1]).length },
    async putListeners({ found }) { await e.store.batch(found.map(([id, v]) => ({ store: 'derived', key: 'artist:' + id, value: { ...v, at: nowMs() } }))); return found.length },
    async listeners({ ids }) { const out = {}; await Promise.all(ids.map(async id => { const v = await e.store.get('derived', 'artist:' + id); if (v) out[id] = v })); return out },
    /** What you know about artists given by Spotify id: plays so far, or null for complete strangers. */
    knownArtists({ ids }) { const t = totalsFor(lifetime); return ids.map(id => { const i = dict().artists.bySpotify.get(id); return i === undefined ? null : t.artistPlays.get(i) ?? 0 }) },
    async djSongs({ ids }) { return djSongs(ids.map(id => dict().tracks.bySpotify.get(id)).filter(t => t !== undefined)) },
    async arrange({ songs, options }) { const c = await ctx(), full = await djSongs(songs), like = c.genres && D.likeness(c.genres), g = new Map(); full.forEach(s => { s.genres = c.genres ? D.genresOf(c, s.artists?.[0]) : [] ; g.set(s.i, s) }); const start = options?.start != null ? g.get(options.start) : null, r = H.smartShuffle(full, { ...options, start, likeness: like, sound: await alike(), now: nowMs() }); return { songs: r.songs.map(tidy), reasons: r.reasons, stopped: r.stopped } },
    async bridge({ from, to, songs, options }) { const full = await djSongs([...new Set([from, ...songs, to])]), at = i => full.find(s => s.i === i), r = H.harmonicPath(at(from), at(to), full.filter(s => s.i !== from && s.i !== to && s.bpm), { ...options, sound: await alike() }); return r && { songs: r.songs.map(tidy), reasons: r.reasons } },
    async score({ songs }) { const c = await ctx(), full = await djSongs(songs), like = c.genres && D.likeness(c.genres); full.forEach(s => { s.genres = c.genres ? D.genresOf(c, s.artists?.[0]) : [] }); const sound = await alike(); return full.map((s, i) => i ? H.transition(full[i - 1], s, { likeness: like, sound, now: nowMs(), weights: { key: 3, bpm: 3, energy: 1.5, genre: 1.5, timbre: 1.5, rhythm: 1, artist: 1 } }) : null) },

    // ---------- how songs sound (core/sound.mjs). Kept per song: the numbers, or null when Spotify has no analysis for it
    async putSound({ found }) { await e.store.batch(found.map(([id, v]) => ({ store: 'derived', key: 'snd:' + id, value: v }))); if (soundCache) { for (const [id, v] of found) soundCache.all.set(id, v); soundCache.map = null } return found.length },
    /** Songs not analysed yet, most played or newest liked first. */
    async soundTodo({ source = 'top', limit = 1000, sections = false } = {}) {
      const { all: known } = await sounds(), all = sections ? new Set([...(await e.store.keys('derived', 'sec:')).map(k => k.slice(4)), ...[...known].filter(x => !x[1]).map(x => x[0])]) : known, list = source === 'liked' ? (await e.store.get('user', 'liked'))?.songs.map(x => x.tr) ?? [] : topOf(totalsFor(lifetime).tracks, rows().length).map(x => x[0]), ids = []; let done = 0, unlinked = 0
      for (const t of list) { if (ids.length + done >= limit) break; const id = rows()[t].s?.[0]; if (!id) { unlinked++; continue } all.has(id) ? done++ : ids.push(id) } return { ids, done, unlinked, of: list.length }
    },
    /** Sections of songs, for finding a song that sounds like one part of another. */
    async putSections({ found }) { await e.store.batch(found.map(([id, l]) => ({ store: 'derived', key: 'sec:' + id, value: l }))); sectionMap = null; return found.length },
    async sectionStatus() { return (await e.store.keys('derived', 'sec:')).length },
    async similarPart({ id, d, name = null, artists = [], limit = 40, weights, others = false }) {
      sectionMap ??= await (async () => { const at = new Map(), l = []; for (const [k, v] of await e.store.entries('derived', 'sec:')) (v ?? []).forEach((s, i) => { const x = `${k.slice(4)}#${i}`; at.set(x, s); l.push([x, s.d]) }); return { at, map: e.time('sectionMap', () => new SoundMap(l)), songs: new Set(l.map(x => x[0].split('#')[0])).size } })(); const { at, map, songs } = sectionMap; need(songs >= 30, 'few_sounds', 'Read the sections of some songs first')
      const mine = trackOf(id), who = new Set([...(mine === undefined ? [] : rows()[mine].ar ?? []), ...artists.map(x => dict().artists.bySpotify.get(x)).filter(x => x !== undefined)]), title = name && L.readTitle(name).core, f = facts(), seen = new Set(), out = [], r = map.nearTo(d, { limit: limit * 6 + 20, weights, skip: x => { const s = x.split('#')[0], t = trackOf(s), row = rows()[t]; return s === id || !!row?.ar?.some(z => who.has(z)) && (others || !!title && !!row.n && L.readTitle(row.n).core === title) } })
      for (const x of r) { const s = x.id.split('#')[0], t = trackOf(s); if (t === undefined) continue; const g = sameAs().of[t]; if (seen.has(g)) continue; seen.add(g); const p = at.get(x.id); out.push({ ...song(t), score: x.score, parts: x.parts, from: p.from, to: p.to, plays: f.plays[t] }); if (out.length >= limit) break } return { songs: out, from: songs }
    },
    async soundStatus() { const { all } = await sounds(); let known = 0; for (const v of all.values()) if (v) known++; return { known, none: all.size - known } },
    async similar({ id, name = null, artists = [], limit = 40, weights, others = false }) {
      const m = await soundMap(); need(m.size >= 30, 'few_sounds', 'Analyse some songs first'); // the playing song can be a release that isn't in the history, so its artists are given too
      const mine = trackOf(id), who = new Set([...(mine === undefined ? [] : rows()[mine].ar ?? []), ...artists.map(a => dict().artists.bySpotify.get(a)).filter(a => a !== undefined)]), title = name && L.readTitle(name).core, group = facts(), r = m.near(id, { limit: limit * 2 + 10, weights, skip: x => { const t = rows()[trackOf(x)], same = t?.ar?.some(a => who.has(a)); return !!same && (others || !!title && !!t.n && L.readTitle(t.n).core === title) } }); need(r, 'no_sound', 'This song hasn’t been analysed yet')
      const seen = new Set(mine === undefined ? [] : [sameAs().of[mine]]), out = []; for (const x of r) { const t = trackOf(x.id); if (t === undefined) continue; const g = sameAs().of[t]; if (seen.has(g)) continue; seen.add(g); out.push({ ...song(t), score: x.score, parts: x.parts, plays: group.plays[t] }); if (out.length >= limit) break } return { songs: out, from: m.size }
    },
    /** How alike one song is to others: { id: { timbre, rhythm, harmony, dynamics } }, only for analysed songs. */
    async soundsLike({ id, ids }) { const m = await soundMap(), out = {}; for (const x of ids) { const c = m.compare(id, x); if (c) out[x] = c } return out },
    /** One song's numbers, and for each the share of analysed songs that have less. */
    async soundOf({ id }) { const { all } = await sounds(), d = all.get(id); if (d === undefined) return null; if (!d) return { none: true }; const l = [...all.values()].filter(Boolean), place = Object.fromEntries(Object.keys(RANKS).map(k => { const v = l.filter(x => x[k] != null); return [k, d[k] == null || v.length < 20 ? null : v.filter(x => x[k] < d[k]).length / v.length] })); return { ...d, place, of: l.length } },
    async soundRank({ by = 'range', top = true, limit = 100, group = null, least = 4 }) {
      const { all } = await sounds(), l = [...all].filter(x => x[1] && trackOf(x[0]) !== undefined); if (!group) { const r = rankBy(l, by, { top, limit }), f = facts(); return { ...r, rows: r.rows.map(x => { const t = trackOf(x.id); return { ...song(t), id: x.id, value: x.value, plays: f.plays[t] } }) } }
      const g = groupBy(l, id => { const r = rows()[trackOf(id)]; return group === 'artist' ? r.ar?.[0] : group === 'album' ? r.al : +(album(r.al)?.rd ? new Date(album(r.al).rd).getFullYear() : NaN) || null }, by, { least }); if (group === 'year') return { rows: g.sort((a, b) => a.g - b.g), known: l.length }
      return { rows: (top ? g : g.reverse()).slice(0, limit).map(({ g: i, n: songs, ...x }) => ({ ...(group === 'artist' ? artist(i) : album(i)), ...x, songs })), known: l.length }
    },
    /** The same song on different releases, where their masters really differ. */
    async masters({ limit = 60 } = {}) {
      const { all } = await sounds(), by = new Map(), f = facts(); for (const [id, d] of all) { const t = trackOf(id); if (!d || t === undefined || !rows()[t].n) continue; const g = sameAs().of[t]; if (!by.has(g)) by.set(g, []); by.get(g).push([t, id, d]) }
      const out = []; for (const l of by.values()) { if (l.length < 2) continue; l.sort((a, b) => f.plays[b[0]] - f.plays[a[0]]); const [a, ...rest] = l; for (const b of rest) { if (Math.abs(a[2].len - b[2].len) > 12) continue; const diff = compareMasters(a[2], b[2]); if (diff.length) out.push({ a: { ...song(a[0]), id: a[1], ...pickDyn(a[2]) }, b: { ...song(b[0]), id: b[1], ...pickDyn(b[2]) }, diff, size: Math.abs((a[2].loud ?? 0) - (b[2].loud ?? 0)) + Math.abs(a[2].range - b[2].range) }) } } return out.sort((x, y) => y.size - x.size).slice(0, limit)
    },
    async scatter({ x = 'loud', y = 'range', limit = 3000 } = {}) { const { all } = await sounds(), f = facts(); return [...all].filter(([id, d]) => d && d[x] != null && d[y] != null && trackOf(id) !== undefined).map(([id, d]) => { const t = trackOf(id), s = song(t); return { id, n: s.n, a: s.a, x: d[x], y: d[y], plays: f.plays[t] } }).sort((p, q) => q.plays - p.plays).slice(0, limit) },
    // instruments heard while songs played: { label: [sum of confidence, readings] }, added up over every time
    async putInstruments({ id, heard, readings }) { const old = (await e.store.get('derived', 'ins:' + id)) ?? { n: 0, sum: {} }, sum = { ...old.sum }; for (const [k, v] of Object.entries(heard)) sum[k] = (sum[k] ?? 0) + v; const v = { n: old.n + readings, sum }; await e.store.batch([{ store: 'derived', key: 'ins:' + id, value: v }]); return v },
    async instruments({ id }) { return (await e.store.get('derived', 'ins:' + id)) ?? null },
    async instrumentTotals() { const out = new Map(); let songs = 0; for (const [k, v] of await e.store.entries('derived', 'ins:')) { if (v.n < 8) continue; songs++; const t = trackOf(k.slice(4)); for (const [name, sum] of Object.entries(v.sum)) { const c = sum / v.n; if (c < 0.25) continue; const o = out.get(name) ?? { name, songs: 0, list: [] }; o.songs++; if (t !== undefined) o.list.push({ ...song(t), share: c }); out.set(name, o) } } return { songs, list: [...out.values()].map(o => ({ ...o, list: o.list.sort((a, b) => b.share - a.share).slice(0, 30) })).sort((a, b) => b.songs - a.songs) } },
    heat({ scale = 'habit', day = null, period: p = lifetime }) { const s = span(p), last = e.table.n ? e.clock.day(e.table.end[e.table.n - 1]) : 0; return e.cached(`heat|${scale}|${day}|${key(p)}`, () => heat({ table: e.table, clock: e.clock }, scale, day ?? new Date(last * DAY).toISOString().slice(0, 10), scale === 'habit' ? { from: Number.isFinite(s.from) ? e.clock.day(s.from) : -Infinity, to: Number.isFinite(s.to) ? e.clock.day(s.to - 1) + 1 : Infinity } : {})) },

    // ---------- habits (core/habits.mjs)
    habitSkips({ period: p = lifetime, least = 6, limit = 100 } = {}) { const s = span(p), [a, b] = e.table.range(s.from, s.to), r = e.cached(`skips|${key(p)}|${least}`, () => W.skips(e.table, rows(), { from: a, to: b, least })); return { ...r, count: r.songs.length, songs: r.songs.slice(0, limit).map(x => ({ ...song(x.t), plays: x.plays, left: x.left, share: x.share, sure: x.sure, stop: x.stop })) } },
    attachment({ times = 5, days = 14 } = {}) { const r = e.cached(`attachment|${times}|${days}`, () => W.attachment(e.table, rows().length, { times, days })), put = l => l.map(x => ({ ...song(x.t), days: x.days, plays: x.plays, first: x.first })); return r && { ...r, instant: put(r.instant), slow: put(r.slow) } },
    /** What you hear at one time of day, on weekends or in one season more than your overall habit predicts. */
    async times({ by = 'hours', what = 'artists', period: p = lifetime, south = false } = {}) {
      const c = what === 'genres' ? await genresOrStop() : await ctx(), s = span(p), [a, b] = e.table.range(s.from, s.to), keysOf = what === 'songs' ? (_, t) => [t] : what === 'genres' ? r => { const g = c.genres.of[r.ar?.[0]]; return g && g.length <= 12 ? g : [] } : undefined, f = await audio()
      const r = e.cached(`times|${by}|${what}|${key(p)}`, () => W.distinctive(e.table, rows(), e.clock, { by, from: a, to: b, ...(keysOf ? { keysOf } : {}) })), names1 = W.splitNames(by, south), tone = names1.map(() => ({ min: 0, energy: 0, valence: 0, bpm: 0 })), hour = by === 'hours'
      for (let i = a; i < b; i++) { const x = f.get(rows()[e.table.tr[i]].s?.[0]); if (!x || !(x.bpm > 0)) continue; const d = e.clock.day(e.table.end[i]), g = hour ? Math.floor(e.clock.hour(e.table.end[i]) / 6) : by === 'week' ? ([0, 6].includes(((d + 4) % 7 + 7) % 7) ? 1 : 0) : Math.floor((new Date(d * DAY).getUTCMonth() + 1) % 12 / 3), m = e.table.ms[i] / 6e4, o = tone[g]; o.min += m; o.energy += (x.energy ?? 0) * m; o.valence += (x.valence ?? 0) * m; o.bpm += x.bpm * m }
      return r.map((x, i) => ({ name: names1[i], minutes: x.minutes, plays: x.plays, sound: tone[i].min > 60 ? { known: tone[i].min / (x.minutes || 1), energy: tone[i].energy / tone[i].min, valence: tone[i].valence / tone[i].min, bpm: tone[i].bpm / tone[i].min } : null, list: x.list.map(q => ({ ...(what === 'songs' ? song(q.key) : what === 'genres' ? genreOf(c.genres, q.key) : artist(q.key)), days: q.days, of: q.of, times: q.times })) }))
    },
    /** How far every month's taste is from the weeks around one date. */
    async driftFrom({ at, days = 45, what = 'artists' }) { const c = what === 'genres' ? await genresOrStop() : await ctx(), t0 = Date.parse(at + 'T12:00:00'), list = months(); need(Number.isFinite(t0), 'bad_date', 'Pick a date first'); const v = e.cached(`drift|${at}|${days}|${what}`, () => W.drift(e.table, e.dict, [t0 - days * DAY, t0 + days * DAY], list.map(m => [m[1], m[2]]), { weigh: what === 'genres' ? t => new Map(Array.from(attribute(t.artists, c.genres.of, c.genres.size).weights, (x, i) => [i, x]).filter(x => x[1] > 0)) : undefined })); need(v, 'too_little', 'There isn’t enough listening around that date to compare with (at least 5 hours).'); return list.map((m, i) => ({ key: m[0], value: v[i] })) },
    comebacks: () => e.cached('comebacks', () => { const r = W.comebacks(e.table, rows(), nowMs()), f = facts(); return r && { ...r, songs: r.songs.map(x => ({ ...song(x.t), chance: x.chance, plays: f.plays[x.t], last: f.last[x.t] })) } }),
    /** songs: in album order, each { key, mode, bpm, energy, loud }, as far as known. */
    sequence({ songs }) { const step = (a, b) => H.transition(a, b, { weights: { key: 2, bpm: 2, energy: 2 }, now: nowMs() }), full = songs.map((s, i) => ({ i, artists: [], code: H.camelot(s.key, s.mode)?.code ?? null, ...s })), m = new Map(), cost = (a, b) => { const k = a * 1000 + b; if (!m.has(k)) { const r = step(full[a], full[b]); m.set(k, r?.score == null ? null : 1 - r.score) } return m.get(k) }; return { ...W.sequencing(songs.length, cost), steps: songs.slice(1).map((_, i) => step(full[i], full[i + 1])), codes: full.map(s => s.code) } },

    // where in songs you listen (ext/passes.mjs)
    async putPasses({ list }) { const by = new Map(); for (const [id, from, to, long] of list) { if (!by.has(id)) by.set(id, []); by.get(id).push([from, to, long]) } const ops = []; for (const [id, l] of by) { let r = (await e.store.get('user', 'pass:' + id)) ?? null; for (const [a, b, d] of l) r = W.addPass(r, a, b, d); if (r) ops.push({ store: 'user', key: 'pass:' + id, value: r }) } await e.store.batch(ops); return ops.length },
    async passes({ id }) { const r = await e.store.get('user', 'pass:' + id); return r && { n: r.n, long: r.d, again: W.replayed(r) } },
    async replayedSongs({ limit = 40 } = {}) { const out = []; let songs = 0; for (const [k, r] of await e.store.entries('user', 'pass:')) { songs++; const t = trackOf(k.slice(5)), again = W.replayed(r); if (t !== undefined && again.length) out.push({ ...song(t), long: r.d, again }) } return { songs, list: out.sort((a, b) => b.again[0].times - a.again[0].times).slice(0, limit) } },

    /** Plain words to songs, by fixed rules (core/ask.mjs). */
    async ask({ text }) {
      const c = await ctx(), f = facts(), liked = new Set((await e.store.get('user', 'liked'))?.songs.map(x => x.tr) ?? []), a = await audio(), names = e.once('askNames', () => { const m = new Map(), add = (n, x, w) => { const k = plain(n); if (!k) return; const l = m.get(k) ?? []; l.push({ ...x, w }); m.set(k, l) }, t = totalsFor(lifetime); dict().artists.rows.forEach((r, i) => r.n && add(r.n, { kind: 'artist', i, n: r.n }, t.artistPlays.get(i) ?? 0)); c.genres?.meta.forEach((r, i) => add(r[0], { kind: 'genre', i, n: r[0] }, 1e6 - (r[9] ?? 0))); rows().forEach((r, i) => { if (r.n && f.plays[i] > 1) add(r.n, { kind: 'song', i, n: r.n }, f.plays[i]) }); for (const l of m.values()) l.sort((x, y) => y.w - x.w); return m })
      const q = parseAsk(String(text ?? '').slice(0, 300), { now: nowMs(), names: s => names.get(plain(s)) ?? [] }); if (!q.filters.length && !q.sort.by) return { chips: [], unknown: q.unknown, songs: [], total: 0, blind: 0 }
      const list = rows().map((r, t) => { const x = a.get(r.s?.[0]), al = dict().albums.rows[r.al]; return { t, plays: f.plays[t], first: f.first[t], last: f.last[t], year: al?.rd ? new Date(al.rd).getFullYear() : null, length: r.d ?? null, bpm: x?.bpm ?? null, key: x?.key ?? null, mode: x?.mode ?? null, energy: x?.energy ?? null, valence: x?.valence ?? null, dance: x?.dance ?? null, acoustic: x?.acoustic ?? null, instrumental: x?.instrumental ?? null, live: x?.live ?? null, loud: x?.loud ?? null, artists: r.ar ?? [], genres: c.genres ? [...new Set((r.ar ?? []).flatMap(z => c.genres.of[z] ?? []))] : [], liked: liked.has(t) } }).filter(s => s.plays > 0 || s.liked)
      const during = new Map(), played = (t, w) => { const k = `${w.from}|${w.to}`; if (!during.has(k)) { const n = new Uint16Array(rows().length), [x, y] = e.table.range(w.from ?? -Infinity, w.to ?? Infinity); for (let i = x; i < y; i++) n[e.table.tr[i]]++; during.set(k, n) } return during.get(k)[t] }
      const parts = by => e.once('askParts|' + by, () => { const k = W.splitNames(by).length, n = new Uint16Array(rows().length * k), all = Array(k).fill(0); for (let i = 0; i < e.table.n; i++) { const d = e.clock.day(e.table.end[i]), g = by === 'hours' ? Math.floor(e.clock.hour(e.table.end[i]) / 6) : by === 'week' ? ([0, 6].includes(((d + 4) % 7 + 7) % 7) ? 1 : 0) : Math.floor((new Date(d * DAY).getUTCMonth() + 1) % 12 / 3); n[e.table.tr[i] * k + g]++; all[g]++ } return { k, n, usual: all.map(x => x / (e.table.n || 1)) } }), share = (t, w) => { const p = parts(w.by); let n = 0; for (let g = 0; g < p.k; g++) n += p.n[t * p.k + g]; return { n, share: n ? p.n[t * p.k + w.part] / n : 0, usual: p.usual[w.part] } }
      let like = null; if (q.filters.some(x => x.type === 'like')) { const m = await soundMap(), near = c.genres && D.likeness(c.genres), top = i => topOf(new Map(rows().map((r, t) => [t, r.ar?.[0] === i && r.s?.[0] && m.at.has(r.s[0]) ? f.plays[t] : 0]).filter(x => x[1])), 5).map(x => rows()[x[0]].s[0]), from = new Map(q.filters.filter(x => x.type === 'like').map(x => [x, x.kind === 'song' ? [rows()[x.i].s?.[0]].filter(z => m.at.has(z)) : x.kind === 'artist' ? top(x.i) : []])); like = (s, w) => { const id = rows()[s.t].s?.[0], ids = from.get(w); if (w.kind === 'song' ? s.t === w.i : s.artists.includes(w.i)) return 0; if (ids.length && id && m.at.has(id)) return Math.max(...ids.map(z => { const p = m.compare(z, id); return p ? p.timbre * 0.5 + p.rhythm * 0.22 + p.harmony * 0.13 + p.dynamics * 0.15 : 0 })); if (!near) return null; const g = w.kind === 'genre' ? [w.i] : c.genres.of[w.kind === 'song' ? rows()[w.i].ar?.[0] : w.i]; if (!g?.length || !s.genres.length) return null; const even = l => l.map(z => [z, 1 / l.length]); return near(even(g), even(s.genres)) } }
      const r = runAsk(q, list, { played, share, like }); return { chips: q.filters.map(x => x.chip), unknown: q.unknown, total: r.total, blind: r.blind, songs: r.songs.map(t => ({ ...song(t), plays: f.plays[t] })) }
    },

    // ---------- Discover
    async discover({ mode, options = {} }) {
      const c = await ctx(), f = facts(), now = nowMs(), t = totalsFor(lifetime), put = l => l.map(x => ({ ...song(x.t), ...x }))
      if (mode === 'forgotten') return put(D.forgotten(f, { now, ...options }))
      if (mode === 'deep') return D.deepCuts(c, f, t.artistPlays, options).map(({ t: k, plays, artistPlays }) => ({ ...song(k), plays, artistPlays }))
      if (mode === 'comfort') return put(D.comfort(f, { now, ...options }))
      if (mode === 'less') { const max = options.maxPopularity ?? 25, r = []; for (const [a, min] of t.artists) { const p = dict().artists.rows[a].p; if (p != null && p <= max) r.push([a, min, p]) } return r.sort((a, b) => b[1] - a[1]).slice(0, 60).map(([i, min, p]) => ({ ...artist(i), min, p, plays: t.artistPlays.get(i) })) }
      throw new SigError('unknown', `No list called ${mode}`)
    },
    /** Compares with someone's file: a Signal export, Spotify's own history files, or CSV with artist and minutes. */
    async compatibility({ name, text }) {
      const c = await ctx(), other = readTaste(text, c), t = totalsFor(lifetime), mine = { artists: new Map([...t.artists].map(([a, m]) => [dict().artists.rows[a].n, m]).filter(x => x[0])), popularity: new Map(dict().artists.rows.filter(r => r.n && r.p != null).map(r => [r.n, r.p])), genres: byGenreName(c, t.artists) }
      const r = D.compatibility(mine, other); need(r, 'empty', 'One of the two lists is empty'); return { ...r, name, read: other.artists.size }
    },
    async tasteFile() { const c = await ctx(), t = totalsFor(lifetime); return csv(['artist', 'minutes'], topOf(t.artists, 2000).map(([a, m]) => [dict().artists.rows[a].n, Math.round(m)]).filter(r => r[0])) },

    // ---------- graph explorer
    async graph({ kind = 'artists', limit = 600, period: p = lifetime, strength = 0.25, links = 6 }) {
      const c = await genresOrStop()
      return e.cached(`graph|${key({ kind, limit, p, strength, links })}`, () => buildGraph(c, { kind, limit, tot: totalsFor(p), strength, links }))
    },
    async layout({ id, n, edges, sizes, start, seed, steps = 400 }, { signal, progress }) {
      const l = new G.Layout(G.makeGraph(n, edges), { seed, size: Float32Array.from(sizes), start }); let t = performance.now()
      for (let k = 0; k < steps && !l.done; k++) { l.step(); if (performance.now() - t > 60) { progress({ id, x: l.x.slice(), y: l.y.slice(), heat: l.heat }); await new Promise(r => setTimeout(r)); if (signal.aborted) throw new SigError('cancelled', 'Stopped'); t = performance.now() } }
      return { id, x: l.x, y: l.y, heat: 0 }
    },
    async terrain({ size = 96, period: p = lifetime }) { const c = await genresOrStop(), t = tableFor(c, p); return e.cached(`terrain|${size}|${key(p)}`, () => terrain(c, t, size)) },
    async solar({ i, period: p = lifetime }) { const c = await ctx(), t = totalsFor(p), al = new Map(); for (const [k, min] of t.tracks) { const r = rows()[k]; if (!r.ar?.includes(i)) continue; const a = r.al ?? -1; if (!al.has(a)) al.set(a, { ...(album(a) ?? { i: -1, n: null }), min: 0, songs: [] }); const o = al.get(a); o.min += min; o.songs.push({ ...song(k), min, plays: t.trackPlays[k] }) } return { ...artist(i), min: t.artists.get(i) ?? 0, plays: t.artistPlays.get(i) ?? 0, first: Number.isFinite(c.first.artists[i]) ? c.first.artists[i] : null, genres: (c.genres?.of[i] ?? []).slice(0, 8).map(g => genreOf(c.genres, g)), albums: [...al.values()].sort((a, b) => b.min - a.min).slice(0, 14).map(a => ({ ...a, songs: a.songs.sort((x, y) => y.min - x.min).slice(0, 12) })) } },
    async origins() { return (await e.store.get('user', 'origins')) ?? {} },
    async putOrigins({ found }) { const o = { ...((await e.store.get('user', 'origins')) ?? {}), ...Object.fromEntries(found) }; await e.store.batch([{ store: 'user', key: 'origins', value: o }]); return Object.keys(o).length },
    /** The newest plays on record, newest first. */
    latest({ limit = 60 } = {}) { const out = []; for (let i = e.table.n - 1; i >= 0 && out.length < limit; i--) out.push({ ...song(e.table.tr[i]), at: e.table.end[i] }); return out },
    async topArtists({ limit = 200, period: p = lifetime }) { const t = totalsFor(p); return topOf(t.artists, limit).map(([i, min]) => ({ ...artist(i), min, plays: t.artistPlays.get(i) })) },

    // ---------- developer console
    async diagnostics() {
      const timing = Object.fromEntries([...e.timing].map(([k, v]) => [k, { runs: v.runs, avgMs: +(v.total / v.runs).toFixed(1), maxMs: +v.max.toFixed(1) }])), g = await e.loadGenres()
      return { rev: e.rev, plays: e.table.n, songs: rows().length, artists: dict().artists.rows.length, albums: dict().albums.rows.length, schema: await e.store.get('meta', 'schema'), cache: e.cache.stats(), timing, network: { ...e.client.stats }, jobs: (await e.jobs.list()).slice(0, 12).map(({ params, cursor, ...j }) => j), genres: g ? { scanned: g.scanned, total: g.size.length } : null, stores: Object.fromEntries(await Promise.all(['meta', 'dict', 'events', 'jobs', 'derived', 'genres', 'user', 'backup'].map(async s => [s, (await e.store.keys(s)).length]))) }
    },
    async consistency() { const { checks, failed } = checkStatistics(await ctx()); return { count: checks.length, failed: failed.slice(0, 20), periods: new Set(checks.map(c => c.period)).size } },
    async integrity() { const ev = (await e.store.entries('events')).reduce((s, x) => s + x[1].n, 0), so = (await e.store.entries('dict', 'tracks:')).reduce((s, x) => s + x[1].length, 0); return checkIntegrity(e, { plays: ev, songs: so }) },
    async clearCaches() { await e.store.batch([{ store: 'derived', clear: true }, { store: 'genres', key: 'index', del: true }]); e.genreIndex = null; audioCache = null; soundCache = null; sectionMap = null; e.commit(); return true },
    /** Gives back memory that can be made again from the store. */
    slim() { audioCache = null; soundCache = null; sectionMap = null; e.trim(); return true },
  }

  // ---------- helpers
  let audioCache = null, soundCache = null, sectionMap = null
  const trackOf = id => dict().tracks.bySpotify.get(id), sameAs = () => e.once('sameAs', () => L.songGroups(rows().map(r => ({ n: r.n, artist: dict().artists.rows[r.ar?.[0]]?.n }))))
  const sounds = async () => soundCache ??= { all: new Map((await e.store.entries('derived', 'snd:')).map(([k, v]) => [k.slice(4), v])), map: null }
  const soundMap = async () => { const c = await sounds(); return c.map ??= e.time('soundMap', () => new SoundMap([...c.all].filter(x => x[1]))) }
  /** For the DJ scores: null until enough songs are analysed to say what "alike" means. */
  const alike = async () => { const m = await soundMap(); return m.size < 30 ? null : (a, b) => a.id && b.id ? m.compare(a.id, b.id) : null }
  const pickDyn = ({ loud, range, full, punch }) => ({ loud, range, full, punch })
  const audio = async () => audioCache ??= new Map((await e.store.entries('derived', 'audio:')).map(([k, v]) => [k.slice(6), v]))
  async function djSongs(list) { const f = facts(), a = await audio(), usual = Math.max(1, ...list.map(t => f.spread[t])); return list.map(t => { const r = rows()[t], x = a.get(r.s?.[0]); return { ...song(t), artists: r.ar ?? [], key: x?.key ?? null, mode: x?.mode ?? null, bpm: x?.bpm ?? null, energy: x?.energy ?? null, dance: x?.dance ?? null, valence: x?.valence ?? null, code: H.camelot(x?.key, x?.mode)?.code ?? null, plays: f.plays[t], lastPlayed: f.plays[t] ? f.last[t] : null, usual: f.spread[t] / usual, checked: x !== undefined } }) }
  const tidy = ({ genres, usual, ...s }) => s
  /** A song for a genre on a path: your most played one from its artists, or the sample Every Noise uses. */
  function pathSong(c, g, t, fresh) { const m = c.genres.meta[g]; if (!fresh) { let best = null, top = 0; const who = new Set(); c.genres.of.forEach((l, a) => { if (l?.includes(g) && t.artistPlays.get(a)) who.add(a) }); for (const [k, min] of t.tracks) { const r = rows()[k]; if (min > top && r.s?.length && who.has(r.ar?.[0]) && c.genres.of[r.ar[0]].length <= 12) { top = min; best = k } } if (best !== null) return { ...song(best), mine: true } } const [who, what] = (m[6] ?? '').split(' "'); return m[5] ? { i: null, n: what?.replace(/"$/, '') ?? null, a: who || null, id: m[5], mine: false } : null }
  function link(c, a, b, t) { const both = []; let known = 0; c.genres.of.forEach((l, x) => { if (l && l.includes(a) && l.includes(b)) { known++; both.push([x, t.artists.get(x) ?? 0]) } }); const n = c.genres.nbr.get(a).find(x => x[0] === b) ?? c.genres.nbr.get(b).find(x => x[0] === a); return { like: n?.[1] ?? null, shared: n?.[2] ?? null, known, who: both.sort((x, y) => y[1] - x[1]).slice(0, 4).map(x => artist(x[0]).n).filter(Boolean) } }
  const byGenreName = (c, artists) => c.genres ? new Map(Array.from(attribute(artists, c.genres.of, c.genres.size).weights, (v, i) => [c.genres.meta[i][0], v]).filter(x => x[1] > 0)) : new Map()
  function readTaste(text, c) {
    const artists = new Map(), add = (n, m) => { if (n && m > 0) artists.set(n, (artists.get(n) ?? 0) + m) }
    if (/^\s*[[{]/.test(text)) { let j; try { j = JSON.parse(text) } catch { throw new SigError('bad_file', 'This file is not valid JSON') } if (j.kind === 'signal-dna') for (const x of j.top?.artists ?? []) add(x.n, x.min); else if (Array.isArray(j)) for (const x of j) add(x.master_metadata_album_artist_name ?? x.artistName, (x.ms_played ?? x.msPlayed ?? 0) / 6e4) }
    else { const [head, ...r] = parseCsv(text), a = head.findIndex(x => /artist/i.test(x)), m = head.findIndex(x => /min|plays|count/i.test(x)); need(a >= 0, 'bad_file', 'The CSV needs a column called “artist”'); for (const x of r) add(x[a]?.replace(/^'/, ''), m >= 0 ? +x[m] : 1) }
    need(artists.size, 'bad_file', 'No artists were found in this file')
    const mine = new Map(dict().artists.rows.map((r, i) => [plain(r.n), i])), known = new Map(), out = new Map(); for (const [n, m] of artists) { const i = mine.get(plain(n)); out.set(i === undefined ? n : dict().artists.rows[i].n, m); if (i !== undefined) known.set(i, m) }
    return { artists: out, genres: byGenreName(c, known), popularity: new Map() }
  }
  function closest(saved, id) { if (saved.has(id)) return saved.get(id); const t = Date.parse(id.slice(4)); let best = null, gap = 45 * DAY; for (const [k, v] of saved) { const d = Math.abs(Date.parse(k.slice(4)) - t); if (d < gap) { gap = d; best = v } } return best }   // a boundary can move a little when new plays arrive

  /** The genre that best stands for an artist: the one most like all the others the artist is listed under. */
  function homeGenre(c, a) { const l = c.genres.of[a]; if (!l?.length) return null; let best = l[0], top = -1; for (const g of l) { let s = 0; for (const h of l) if (h !== g) s += c.genres.nbr.between(g, h); if (s > top) { top = s; best = g } } return best }
  function buildGraph(c, { kind, limit, tot, strength, links }) {
    let nodes, edges = []
    if (kind === 'collab') {        // who made songs together, from the credits of songs you played
      const l = W.collaborations(rows(), tot.tracks), w = new Map(); for (const [a, b, , m] of l) { w.set(a, (w.get(a) ?? 0) + m); w.set(b, (w.get(b) ?? 0) + m) } const top = topOf(w, limit), at = new Map(top.map(([a], i) => [a, i]))
      nodes = top.map(([a]) => { const g = homeGenre(c, a); return { ...artist(a), min: tot.artists.get(a) ?? 0, plays: tot.artistPlays.get(a) ?? 0, first: c.first.artists[a], genre: g === null ? null : c.genres.meta[g][0], ...(g === null ? {} : { color: c.genres.meta[g][4] }) } }); for (const [a, b, n] of l) { const i = at.get(a), j = at.get(b); if (i !== undefined && j !== undefined) edges.push([i, j, Math.min(1, 0.3 + Math.log1p(n) / 4), n]) }
    } else if (kind === 'genres') {
      const w = attribute(tot.artists, c.genres.of, c.genres.size).weights, top = topOf(new Map(Array.from(w, (v, i) => [i, v]).filter(x => x[1] > 0)), limit), at = new Map(top.map(([g], i) => [g, i]))
      nodes = top.map(([g, min]) => ({ ...genreOf(c.genres, g), min, first: Number.isFinite(c.genreFirst[g]) ? c.genreFirst[g] : null }))
      const seen = new Set(); top.forEach(([g], i) => { let k = 0; for (const [h, s] of c.genres.nbr.get(g)) { const j = at.get(h); if (j === undefined || s < strength * 0.4) continue; if (k++ >= links) break; const id = Math.min(i, j) * limit + Math.max(i, j); if (!seen.has(id)) { seen.add(id); edges.push([i, j, s]) } } })
    } else {
      const top = topOf(tot.artists, limit), at = new Map(top.map(([a], i) => [a, i])), idf = Array.from(c.genres.size, n => Math.log(c.genres.artists / Math.max(1, n))), vec = top.map(([a]) => { const l = c.genres.of[a] ?? [], len = Math.sqrt(l.reduce((s, g) => s + idf[g] ** 2, 0)); return l.map(g => [g, idf[g] / len]) }), by = new Map()
      nodes = top.map(([a, min]) => ({ ...artist(a), min, plays: tot.artistPlays.get(a), first: c.first.artists[a], genre: null }))
      vec.forEach((l, i) => { for (const [g, v] of l) { if (!by.has(g)) by.set(g, []); by.get(g).push([i, v]) } })
      // likeness by shared genres (rare genres count more); only artists that share one are compared
      const seen = new Set(); vec.forEach((l, i) => { const s = new Map(); for (const [g, v] of l) for (const [j, u] of by.get(g)) if (j !== i) s.set(j, (s.get(j) ?? 0) + v * u); for (const [j, x] of [...s].filter(q => q[1] >= strength).sort((a, b) => b[1] - a[1]).slice(0, links)) { const id = Math.min(i, j) * limit + Math.max(i, j); if (!seen.has(id)) { seen.add(id); edges.push([i, j, Math.min(1, x)]) } } })
      top.forEach(([a], i) => { const g = homeGenre(c, a); if (g !== null) { nodes[i].genre = c.genres.meta[g][0]; nodes[i].color = c.genres.meta[g][4] } })
    }
    const g = G.makeGraph(nodes.length, edges), group = G.communities(g), pr = G.pageRank(g), bt = G.betweenness(g, { sample: 300 }), cc = G.clustering(g), comp = G.components(g), deg = G.degree(g), names = new Map(), every = new Map()
    nodes.forEach((n, i) => { Object.assign(n, { group: group[i], rank: pr[i] * nodes.length, between: bt.score[i], cluster: cc[i], links: deg[i], island: comp.id[i] }); const k = kind === 'genres' ? n.n : n.genre; if (k) { if (!names.has(group[i])) names.set(group[i], new Map()); const m = names.get(group[i]); m.set(k, (m.get(k) ?? 0) + Math.sqrt(n.min)); every.set(k, (every.get(k) ?? 0) + Math.sqrt(n.min)) } })
    // a group is named after what is common inside it and less common outside
    const title = m => { let s = 0; for (const v of m.values()) s += v; return topOf(new Map([...m].map(([k, v]) => [k, (v / s) * Math.sqrt(v / every.get(k))])), 2).map(x => x[0]).join(' / ') }
    return { nodes, edges, groups: [...new Set(group)].map(id => ({ id, name: names.has(id) ? title(names.get(id)) : 'No genre known', count: group.reduce((s, x) => s + (x === id), 0) })).sort((a, b) => b.count - a.count), merges: G.mergeOrder(g, group), modularity: G.modularity(g, group), islands: comp.sizes.length, exact: bt.exact }
  }
  /** Minutes smoothed over the Every Noise map: x is dense to spiky, y is electric to organic. */
  function terrain(c, t, size) { const h = new Float32Array(size * size), R = 3, peaks = []; for (const r of t.rows) { if (!(r.min > 0)) continue; const m = c.genres.meta[r.g], x = (m[1] / 1610) * (size - 1), y = (m[2] / 22710) * (size - 1), v = Math.log1p(r.min); peaks.push([r.g, x, y, r.min]); for (let j = Math.max(0, Math.floor(y - R * 2)); j <= Math.min(size - 1, y + R * 2); j++) for (let i = Math.max(0, Math.floor(x - R * 2)); i <= Math.min(size - 1, x + R * 2); i++) h[j * size + i] += v * Math.exp(-((i - x) ** 2 + (j - y) ** 2) / (2 * 1.6 ** 2)) } return { size, h, peaks: peaks.sort((a, b) => b[3] - a[3]).slice(0, 40).map(([g, x, y, min]) => ({ ...genreOf(c.genres, g), x, y, min })) } }
  return api
}
