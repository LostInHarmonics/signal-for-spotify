import test from 'node:test'
import assert from 'node:assert/strict'
import * as X from '../src/core/explore.mjs'
import * as D from '../src/core/discover.mjs'
import { totals } from '../src/core/aggregate.mjs'
import { redact, redactText, diffSnapshots, findProblems, checkIntegrity, Ring } from '../src/core/diag.mjs'
import { csv, parseCsv, csvCell, reportHtml, reportJson, reportCsv } from '../src/core/report.mjs'
import { periodStats } from '../src/core/dna.mjs'
import { listener, T0 } from './fixtures.mjs'
import { DAY } from '../src/core/time.mjs'
import { Neighbours } from '../src/core/genres.mjs'
import { EventTable } from '../src/core/events.mjs'

// ten genres in a line, each alike only to its neighbours
const line = Neighbours.from(Array.from({ length: 10 }, (_, g) => [[g - 1, 0.5, 5], [g + 1, 0.5, 5]].filter(x => x[0] >= 0 && x[0] < 10)))
const world = pick => { const c = listener({ artists: 100, days: 100, perDay: 30, genres: 10, pick }); c.genres.nbr = line; c.genres.size = new Uint32Array(10).fill(50); c.genres.meta = Array.from({ length: 10 }, (_, g) => ['g' + g, 0, 0, 100, '#fff', '', '', 'g' + g, '', g + 1]); return c }
const all = c => totals(c.table, c.dict, 0, c.table.n)

test('genre table: known artists, shares, corrected shares and milestones', () => { const c = world((d, r) => r.int(3) * 10 + r.int(2)), t = X.genreTable(c, all(c)); assert.equal(t.rows[0].known, 3); assert.equal(t.rows[1].known, 3); assert.equal(t.rows[5].known, 0); assert.equal(t.rows[5].min, 0); assert.equal(t.rows[0].share, 0.06); assert.equal(t.rows[0].level.next.name, 'Bronze'); assert.equal(t.rows[9].obscurity, 1); assert.equal(t.rows[5].found, null); assert.ok(t.rows[0].found >= T0) })
test('genre path follows likeness and explains itself step by step', () => { const near = X.genreNeighbours(line); assert.deepEqual(X.genrePath(near, [2], [6]).path, [2, 3, 4, 5, 6]); assert.deepEqual(X.genrePath(near, [0, 5], [6]).path, [5, 6]); assert.equal(X.genrePath(near, [2], [6], { avoid: [4] }), null) })
test('one-way neighbour lists are made two-way', () => { const n = X.genreNeighbours(Neighbours.from([[[1, 0.4]], [], []])); assert.equal(n(1)[0][0], 0) })
test('black hole only ever moves away and never repeats', () => { const b = X.blackHole(X.genreNeighbours(line), 0, { steps: 8 }); assert.equal(new Set(b.map(x => x.g)).size, b.length); for (let i = 1; i < b.length; i++) assert.ok(b[i].far > b[i - 1].far) })
test('blind spots: an ignored genre between well-known ones is found', () => { const c = world((d, r) => { const g = [0, 1, 2, 3, 5, 6, 7, 8, 9][r.int(9)]; return g + 10 * r.int(10) }); c.genres.nbr = Neighbours.from(Array.from({ length: 10 }, (_, g) => Array.from({ length: 10 }, (_, h) => [h, 0.5]).filter(x => x[0] !== g))); const b = X.blindSpots(c, X.genreTable(c, all(c))); assert.deepEqual(b.map(x => x.g), [4]) })
test('related genres are unexplored and say what led there', () => { const c = world((d, r) => r.int(10) * 10 + 2), r = X.relatedGenres(c, X.genreTable(c, all(c))); assert.deepEqual(r.map(x => x.g).sort(), [1, 3]); assert.deepEqual(r[0].via, [2]) })
test('roulette lands on unexplored genres, repeats with a seed, stays near home when asked', () => { const c = world((d, r) => r.int(10) * 10 + 2), t = X.genreTable(c, all(c)); const a = X.roulette(c, t, { seed: 4, count: 3 }); assert.deepEqual(a, X.roulette(c, t, { seed: 4, count: 3 })); assert.ok(a.every(x => x.g !== 2)); assert.ok([1, 3].includes(X.roulette(c, t, { seed: 9, novelty: 0, obscure: 0 })[0].g)) })
test('iceberg sorts artists by popularity and counts the unknown ones', () => { const c = world((d, r) => r.int(100)); c.dict.artists.rows[7].p = null; const b = X.iceberg(c, all(c), { least: 1 }); assert.equal(b.unknown, 1); assert.equal(b.levels.reduce((s, l) => s + l.count, 0), 99); assert.ok(b.levels[0].artists.every(a => a[2] >= 70)) })
test('progression counts discoveries month by month', () => assert.deepEqual(X.progression([5, 1, Infinity], [['a', 0, 2], ['b', 2, 9]]), [['a', 1], ['b', 2]]))

test('forgotten favorites, comfort zone and deep cuts', () => {
  const c = listener({ artists: 6, songs: 4, days: 900, perDay: 6, pick: (d, r) => d < 300 ? r.int(3) : 3 + r.int(3) }), f = D.songFacts(c.table, c.dict.tracks.rows.length), now = T0 + 900 * DAY, g = D.forgotten(f, { now }); assert.ok(g.length === 12 && g.every(x => c.dict.tracks.rows[x.t].ar[0] < 3)); assert.ok(D.comfort(f, { now, limit: 5 }).every(x => c.dict.tracks.rows[x.t].ar[0] >= 3))
  c.dict.tracks.upsert({ f: 9999, n: 'Rare', s: ['r'.repeat(22)], ar: [3] }); const f2 = D.songFacts(c.table, c.dict.tracks.rows.length); assert.deepEqual(D.deepCuts(c, f2, all(c).artistPlays, { artists: 3 }).map(x => c.dict.tracks.rows[x.t].n), ['Rare'])
})
test('likeness of genre mixes: 1 with itself, partial for related, 0 for unrelated', () => { const l = D.likeness({ nbr: line }); assert.ok(Math.abs(l([[2, 1]], [[2, 1]]) - 1) < 1e-9); assert.equal(l([[2, 1]], [[3, 1]]), 0.5); assert.equal(l([[2, 1]], [[7, 1]]), 0) })
test('compatibility: identical 100%, strangers 0%', () => { const m = o => new Map(Object.entries(o)), a = { artists: m({ x: 5, y: 5 }), genres: m({ g: 10 }), popularity: m({ x: 10 }) }; const s = D.compatibility(a, a); assert.ok(Math.abs(s.score - 1) < 1e-9 && Math.abs(s.overlap - 1) < 1e-9); assert.deepEqual(s.obscure.map(x => x.name), ['x']); const z = D.compatibility(a, { artists: m({ q: 1 }), genres: m({ h: 1 }) }); assert.ok(z.score < 1e-9 && z.sharedCount === 0); assert.equal(D.compatibility(a, { artists: new Map(), genres: new Map() }), null) })
test('outward: starts near home, ends further away', () => { const c = world((d, r) => r.int(10) * 10); const o = D.outward(c, X.genreTable(c, all(c)), { steps: 9 }); assert.ok(o.length >= 3 && !o.some(x => x.g === 0)); assert.ok(o[0].near >= o.at(-1).near) })

test('redaction hides secrets and people, in text and in fields', () => {
  const t = redactText('Authorization: Bearer abcdef1234567890 a.b+c@mail.example.com /Users/somebody/x https://x.y/api?token=abc123&z=1 https://api/v1/users/someone/streams spotify:user:someone 10.0.0.7 127.0.0.1 ' + 'a'.repeat(64))
  for (const bad of ['abcdef1234567890', 'mail.example', 'somebody', 'abc123', 'someone', '10.0.0.7', 'aaaa']) assert.ok(!t.includes(bad), bad); assert.ok(t.includes('z=1') && t.includes('127.0.0.1'))
  const o = { accessToken: 'x', password: 'p', nested: { apiKey: 'k', Cookie: 'c', username: 'me', plays: 3 }, list: [{ email: 'q' }], big: new Float64Array(5) }; o.loop = o; const r = redact(o), s = JSON.stringify(r); for (const bad of ['"x"', '"p"', '"k"', '"c"', '"me"', '"q"']) assert.ok(!s.includes(bad), bad); assert.equal(r.nested.plays, 3); assert.equal(r.loop, '[repeated]'); assert.equal(r.big, '[Float64Array of 5]')
})
test('snapshots: changes are listed, noise is not; problems are found', () => { assert.deepEqual(diffSnapshots({ a: 1, b: { c: 100, d: 'x' } }, { a: 1, b: { c: 101, d: 'y' }, e: 2 }), [['b.d', 'x', 'y'], ['e', undefined, 2]]); const p = findProblems({ jobs: [{ type: 'history', state: 'failed', error: { message: 'no net' } }], perf: { frameP95: 50 } }); assert.deepEqual(p.map(x => x.level), ['error', 'warning']); assert.deepEqual(findProblems({}), []) })
test('integrity check catches broken links and order', () => { const c = listener({ days: 5, pick: () => 1 }); assert.ok(checkIntegrity(c).ok); assert.equal(checkIntegrity(c, { plays: 3, songs: c.dict.tracks.rows.length }).ok, false); c.table.tr[2] = 99999; c.table.end[4] = 5; assert.equal(checkIntegrity(c).failed.length, 3) })
test('ring keeps the newest', () => { const r = new Ring(3); for (let i = 0; i < 9; i++) r.push(i); assert.deepEqual(r.items, [6, 7, 8]) })

test('CSV: quotes, line breaks and formula cells survive a round trip safely', () => { const rows = [['a,b', 'say "hi"', 'two\nlines'], ['=1+1', -5, null]]; const t = csv(['x', 'y', 'z'], rows); assert.deepEqual(parseCsv(t), [['x', 'y', 'z'], ['a,b', 'say "hi"', 'two\nlines'], ["'=1+1", '-5', '']]); assert.equal(csvCell(-3), '-3') })
test('reports carry every metric; the web page is one file with no scripts, links or unescaped names', () => {
  const c = listener({ pick: (d, r) => r.int(40) }), stats = periodStats(c, { from: -Infinity, to: Infinity }), r = { period: { label: 'All <b>' }, stats, method: 'm', gaps: 'g', top: { artists: [{ n: '<script>x</script>', min: 5, plays: 1 }], songs: [{ n: null, a: 'A', min: 1 }], albums: [], genres: [] } }
  const h = reportHtml(r); assert.ok(!/<script|https?:|<link|<img/.test(h)); assert.ok(h.includes('&lt;script&gt;') && h.includes('Unknown name') && h.includes('All &lt;b&gt;')); assert.equal(JSON.parse(reportJson(r)).kind, 'signal-dna'); assert.ok(parseCsv(reportCsv(r)).length > 28)
})
