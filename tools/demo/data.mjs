// A made-up listener for pictures, the demo video and trying pages without Spotify. Every name, genre, date and number is invented by this file; the same seed always gives the same data.
import { rng } from '../../src/core/rng.mjs'
const A62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', DAY = 864e5
export const id = (kind, n) => { let s = ''; for (let v = n + 1; v; v = Math.floor(v / 62)) s = A62[v % 62] + s; return (kind + 'demo').padEnd(22 - s.length, '0') + s }
export function demo({ seed = 11, genres = 3000, artists = 420, from = Date.UTC(2022, 0, 5), to = Date.UTC(2026, 10, 30) } = {}) {
  const r = rng(seed), pick = l => l[r.int(l.length)], unique = make => { const seen = new Set(); return () => { for (;;) { const n = make(); if (!seen.has(n)) { seen.add(n); return n } } } }
  const syl = ['va', 'lo', 'mi', 'ren', 'ta', 'so', 'ki', 'dra', 'nel', 'ou', 'phe', 'zu', 'bri', 'ka', 'ston', 'wyn', 'ere', 'sha', 'mo', 'lith', 'qua', 'ner', 'ilo', 'fen'], cap = s => s[0].toUpperCase() + s.slice(1), word = () => cap(Array.from({ length: 2 + r.int(2) }, () => pick(syl)).join(''))
  const artistName = unique(() => r() < 0.45 ? word() : r() < 0.5 ? `${word()} ${word()}` : `The ${word()}s`), songName = () => r() < 0.5 ? pick(['Slow', 'Paper', 'Second', 'Northern', 'Quiet', 'Copper', 'Late', 'Hollow', 'Bright', 'Borrowed']) + ' ' + pick(['Weather', 'Signals', 'Rooms', 'Harbor', 'Engines', 'Windows', 'Gravity', 'Letters', 'Orchard', 'Static']) : word()
  // Genres sit in twelve families. Position and color follow the family, like a map where related things are close.
  const FAMILY = [['ambient', 250, 0.18, 0.12], ['drone', 235, 0.1, 0.3], ['house', 330, 0.82, 0.28], ['techno', 300, 0.9, 0.5], ['bass', 285, 0.75, 0.62], ['pop', 350, 0.55, 0.22], ['folk', 95, 0.2, 0.52], ['jazz', 40, 0.38, 0.4], ['rock', 15, 0.5, 0.7], ['metal', 0, 0.62, 0.9], ['hip hop', 65, 0.8, 0.8], ['classical', 200, 0.08, 0.72]]
  const lead = ['northern', 'coastal', 'deep', 'soft', 'lunar', 'velvet', 'micro', 'desert', 'future', 'dusty', 'neon', 'garden', 'slow', 'bright', 'hollow', 'tidal', 'modern', 'garage', 'cinema', 'glass', 'warehouse', 'attic', 'river', 'winter', 'solar', 'paper', 'midnight', 'alpine', 'harbor', 'static', 'copper', 'cloud', 'marble', 'orbit', 'canyon', 'meadow', 'signal', 'ember', 'fjord', 'mirror', 'summer', 'granite', 'saffron', 'cobalt', 'lantern', 'prairie', 'quartz', 'willow', 'echo', 'basement'], tail = ['', '', '', 'wave', 'step', 'core', 'revival', 'fusion', 'noir']
  const names = new Set(), G = []
  while (G.length < genres) { const f = r.int(FAMILY.length), [base, hue, fx, fy] = FAMILY[f], n = [pick(lead), base, pick(tail)].filter(Boolean).join(' '); if (names.has(n)) continue; names.add(n); const at = c => { for (;;) { const v = c + (r() + r() + r() - 1.5) * 0.3; if (v > 0.01 && v < 0.99) return v } }; G.push({ n, f, slug: n.replace(/ /g, ''), x: at(fx), y: at(fy), hue: hue + r.int(26) - 13, size: 30 + Math.floor(r() ** 2.4 * 520), rank: 0, ids: [] }) }
  G.sort((a, b) => a.y - b.y)      // top to bottom, as in the real map
  ;[...G].sort((a, b) => b.size - a.size).forEach((g, i) => { g.rank = i + 1 })
  const near = G.map((g, i) => G.map((h, j) => [Math.hypot(g.x - h.x, g.y - h.y) + Math.abs(g.hue - h.hue) / 900, j]).filter(x => x[1] !== i).sort((a, b) => a[0] - b[0]).slice(0, 14).map(x => x[1]))
  const artist = Array.from({ length: artists }, (_, i) => { const big = i < 60, g = r.int(G.length), l = new Set([g]); for (let k = 0, n = 2 + r.int(5); k < n; k++) l.add(pick(near[g])); return { i, id: id('ar', i), n: artistName(), g: [...l], f: G[g].f, big, songs: Array.from({ length: big ? 14 : 5 }, (_, s) => ({ id: id('tr', i * 20 + s), n: songName(), al: `${pick(['First', 'Blue', 'Second', 'Open', 'Night'])} ${pick(['Room', 'Atlas', 'Season', 'Line', 'Field'])}`, ms: 15e4 + r.int(18e4) })) } })
  for (const a of artist) for (const g of a.g) G[g].ids.push(a.id)
  let filler = 0; for (const g of G) while (g.ids.length < g.size) g.ids.push(id('xx', filler++ % 60000))      // the rest of each genre: artists this listener has never played
  // Taste moves: each stretch of time prefers a few families, and a handful of favorites in them.
  const ERAS = [[6, 7], [6, 0], [2, 3, 5], [2, 4], [8, 9], [0, 1, 7], [5, 2, 7]], span = (to - from) / ERAS.length, plays = [], byFamily = FAMILY.map((_, f) => artist.filter(a => a.f === f))
  for (let d = from; d < to; d += DAY) {
    const at = (d - from) / span, e = Math.floor(at), mood = ERAS[r() < Math.max(0, at - e - 0.75) * 2 && ERAS[e + 1] ? e + 1 : e], wd = new Date(d).getUTCDay(); let n = Math.max(0, Math.round((wd === 0 || wd === 6 ? 15 : 10) * (0.35 + r() * 1.3))); if (r() < 0.07) n = 0
    let t = d + (r() < 0.35 ? 7.5 : 17.5) * 36e5 + r.int(36e5); while (n > 0) { const own = byFamily[r() < 0.86 ? pick(mood) : r.int(12)]; const a = own[Math.floor(r() ** 2.6 * own.length)], s = a.songs[Math.floor(r() ** 1.7 * a.songs.length)], ms = r() < 0.12 ? 2e4 + r.int(5e4) : s.ms; t += ms + r.int(9000); plays.push({ t, a, s, ms }); n-- }
  }
  const color = g => { const h = ((g.hue % 360) + 360) % 360, f = k => { const q = (k + h / 30) % 12; return Math.round(255 * (0.5 - 0.3 * Math.max(-1, Math.min(q - 3, 9 - q, 1)))).toString(16).padStart(2, '0') }; return '#' + f(0) + f(8) + f(4) }
  const meta = G.map((g, i) => [g.n, Math.round(g.x * 1400) + 20, Math.round(g.y * 22000) + 20, 90 + Math.round(70 * g.size / 550), color(g), id('sm', i), `${artistName()} "${songName()}"`, g.slug, id('pl', i), g.rank])
  // The same answers stats.fm would give for this listener, so the normal import can be used
  const day = t => new Date(t).toISOString(), im = (k, n) => `/cover/${k}${n}.svg`, seen = new Map(), alb = new Map()
  for (const a of artist) for (const s of a.songs) { const k = a.n + s.al; if (!alb.has(k)) alb.set(k, { id: alb.size + 1, name: s.al, externalIds: { spotify: [id('al', alb.size)] }, image: im('al', alb.size), releaseDate: Date.UTC(1996 + r.int(29), r.int(12), 1), totalTracks: 10 }); seen.set(s.id, { id: seen.size + 1, name: s.n, durationMs: s.ms, spotifyPopularity: Math.floor(r() ** 1.6 * 80), externalIds: { spotify: [s.id] }, album: alb.get(k).id }) }
  const lists = { tracks: [...seen.values()], albums: [...alb.values()], artists: artist.map(a => ({ id: a.i + 1, name: a.n, externalIds: { spotify: [a.id] }, image: im('ar', a.i), spotifyPopularity: a.big ? 25 + r.int(50) : r.int(45), followers: 1000 + r.int(1e6) })) }
  const streams = plays.map(p => { const t = seen.get(p.s.id); return { endTime: day(p.t), playedMs: p.ms, trackId: t.id, trackName: t.name, albumId: t.album, artistIds: [p.a.i + 1] } })
  const mins = new Map(), count = new Map(); for (const p of plays) { mins.set(p.a.id, (mins.get(p.a.id) ?? 0) + p.ms / 6e4); count.set(p.a.id, (count.get(p.a.id) ?? 0) + 1) }
  const heat = Object.fromEntries(G.map(g => { const own = g.ids.filter(a => mins.has(a)); return [g.slug, [own.length, g.ids.length, 0, Math.round(own.reduce((s, a) => s + mins.get(a), 0))]] }))
  return { meta, packed: G.map(g => [g.slug, g.ids.join('')]), streams, lists, fmArtists: [...mins].sort((a, b) => b[1] - a[1]).map(([i, m]) => [i, Math.round(m), count.get(i)]), heat }
}
/** What stats.fm would answer. */
export function statsfm(D, u) {
  const q = u.searchParams, S = D.streams; if (/stats$/.test(u.pathname)) return { items: { count: S.length, durationMs: S.reduce((s, x) => s + x.playedMs, 0) } }
  const list = /\/(tracks|artists|albums)\/list$/.exec(u.pathname); if (list) { const by = new Map(D.lists[list[1]].map(x => [x.id, x])); return { items: q.get('ids').split(',').map(i => by.get(+i)).filter(Boolean) } }
  if (q.get('order') === 'asc') return { items: S.slice(0, 1) }; const a = +q.get('after'), b = +q.get('before'); return { items: S.filter(x => { const t = Date.parse(x.endTime); return t >= a && t < b }) }
}
/** A plain cover drawn from the number in its name: two colors and one shape. */
export function cover(name) { const r = rng([...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 5)), h = r.int(360), c = (d, l) => `hsl(${(h + d) % 360} 45% ${l}%)`, k = r.int(4), z = 18 + r.int(22), x = 30 + r.int(40), y = 30 + r.int(40); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="300" height="300"><path fill="${c(0, 32)}" d="M0 0h100v100H0z"/>${[`<circle cx="${x}" cy="${y}" r="${z}" fill="${c(40, 64)}"/>`, `<path d="M0 ${y}h100v${z}H0z" fill="${c(180, 60)}"/>`, `<path d="M0 100L${x} ${100 - z * 2}L100 100z" fill="${c(30, 66)}"/>`, `<path d="M${x} 0h${z}v100h-${z}z" fill="${c(200, 62)}"/>`][k]}</svg>` }
/** Tempo, key and energy for a song, invented from its id so it never changes. */
export function features(tid) { let h = 7; for (const c of tid) h = (h * 33 + c.charCodeAt(0)) >>> 0; const r = rng(h); return { id: tid, key: r.int(12), mode: r() < 0.55 ? 1 : 0, tempo: 84 + r.int(56) + r.int(10) / 10, time_signature: 4, loudness: -5 - r() * 9, energy: 0.25 + r() * 0.7, danceability: 0.3 + r() * 0.6, valence: r(), acousticness: r(), instrumentalness: r() * 0.5, liveness: r() * 0.3, speechiness: r() * 0.2, duration_ms: 15e4 + r.int(18e4) } }
