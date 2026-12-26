import test from 'node:test'
import assert from 'node:assert/strict'
import { MemoryStore, migrate, rollback } from '../src/core/store.mjs'
import { EventTable, mergeEvents, SOURCE, FLAG, samePlay } from '../src/core/events.mjs'
import { Dictionaries } from '../src/core/dict.mjs'
import { Engine } from '../src/core/engine.mjs'
import { createClient } from '../src/core/net.mjs'
import { parseHistory, unzip, isHistoryFile } from '../src/core/import-files.mjs'
import { LocalClock, resolvePeriod, dayName, DAY } from '../src/core/time.mjs'
import { LRU } from '../src/core/lru.mjs'

const ev = (end, ms, tr, src = SOURCE.statsfm, fl) => ({ end, ms, tr, src, fl })
const M = 6e4

test('events stay sorted and survive being saved in monthly parts', () => {
  const t = EventTable.from([ev(Date.UTC(2021, 2, 1), 1000, 2), ev(Date.UTC(2021, 0, 5), 1000, 1), ev(Date.UTC(2021, 0, 31, 23, 59), 1000, 3)])
  assert.deepEqual([...t.tr], [1, 3, 2]); const c = t.chunks(); assert.deepEqual(c.map(x => x[0]), ['2021-01', '2021-03']); assert.equal(c[0][1].n, 2)
  assert.deepEqual([...EventTable.fromChunks(c.map(x => x[1])).end], [...t.end]); assert.equal(t.chunks(new Set(['2021-03'])).length, 1)
})
test('unknown length is kept as unknown, not 0 minutes', () => { const t = EventTable.from([ev(1e12, null, 1, SOURCE.local)]); assert.equal(t.row(0).ms, null); assert.ok(t.fl[0] & FLAG.noLength) })
test('the same play from two sources is merged; the better source decides the times', () => {
  const t = EventTable.from([ev(1e12, 180000, 7)]), m = mergeEvents(t, [ev(1e12 + 4000, 182000, 7, SOURCE.export)])
  assert.deepEqual(m.report, { added: 0, merged: 1, repeated: 0 }); assert.equal(m.table.n, 1); assert.equal(m.table.src[0], 3); assert.equal(m.table.ms[0], 182000); assert.equal(t.src[0], 1, 'the old table is untouched')
})
test('a real repeat right after is not merged', () => { const t = EventTable.from([ev(1e12, 180000, 7)]), m = mergeEvents(t, [ev(1e12 + 185000, 180000, 7, SOURCE.export)]); assert.equal(m.table.n, 2) })
test('different songs are never merged, even at the same moment', () => { assert.equal(samePlay(ev(1e12, 1e5, 1), ev(1e12, 1e5, 2)), false) })
test('reading the same month twice changes nothing', () => { const rows = Array.from({ length: 50 }, (_, i) => ev(1e12 + i * 2e5, 2e5, i % 7)), a = mergeEvents(new EventTable(0), rows).table, b = mergeEvents(a, rows); assert.equal(b.table.n, 50); assert.equal(b.report.repeated, 50) })
test('a play logged here is absorbed once and stays absorbed', () => {
  let t = EventTable.from([ev(1e12, 200000, 7)]); const log = ev(1e12 - 170000, null, 7, SOURCE.local)
  let m = mergeEvents(t, [log]); assert.equal(m.report.merged, 1); assert.equal(m.table.ms[0], 200000); assert.ok(!(m.table.fl[0] & FLAG.noLength)); m = mergeEvents(m.table, [log]); assert.equal(m.table.n, 1); assert.equal(m.report.repeated, 1)
})
test('stats.fm catches up on a play this Mac logged first', () => { const t = EventTable.from([ev(1e12 - 170000, null, 7, SOURCE.local)]), m = mergeEvents(t, [ev(1e12, 200000, 7)]); assert.equal(m.table.n, 1); assert.equal(m.table.ms[0], 200000); assert.equal(m.table.end[0], 1e12) })

test('dictionary: ids join rows, names alone do not, facts are not overwritten by blanks', () => {
  const d = new Dictionaries(), a = d.artists.upsert({ f: 1, n: 'Björk', s: ['x'] }), t1 = d.tracks.upsert({ f: 10, n: 'Hyperballad', ar: [a], s: ['s1'] }), t2 = d.tracks.upsert({ f: 11, n: 'Hyperballad', ar: [a], s: ['s2'] })
  assert.notEqual(t1, t2); assert.equal(d.tracks.upsert({ s: ['s1'], n: null, d: 5 }), t1); assert.equal(d.tracks.rows[t1].n, 'Hyperballad'); assert.equal(d.tracks.rows[t1].d, 5); assert.equal(d.tracks.byName.get('hyperballad|bjork'), t1)
})
test('dictionary saves only changed blocks and reloads the same', async () => {
  const s = new MemoryStore(), d = new Dictionaries(); for (let i = 0; i < 2500; i++) d.artists.upsert({ f: i, n: 'A' + i })
  await s.batch(d.ops()); d.saved(); assert.equal(d.ops().length, 0); d.artists.upsert({ f: 1500, p: 3 }); assert.deepEqual(d.ops().map(o => o.key), ['artists:000001'])
  const e = await Dictionaries.load(s); assert.equal(e.artists.rows.length, 2500); assert.equal(e.artists.byFm.get(2400), 2400)
})

test('migrations: a failing step leaves data and version alone; the next try succeeds; rollback restores', async () => {
  const s = new MemoryStore(); await s.batch([{ store: 'user', key: 'a', value: 1 }]); let broken = true
  const steps = [{ name: 'one', up: async () => [{ store: 'user', key: 'a', value: 2 }] }, { name: 'two', up: async () => { if (broken) throw Error('boom'); return [{ store: 'user', key: 'a', value: 3 }] } }]
  await assert.rejects(migrate(s, steps), e => e.code === 'migration_failed' && e.retryable); assert.equal(await s.get('meta', 'schema'), 1); assert.equal(await s.get('user', 'a'), 2)
  broken = false; await migrate(s, steps); assert.equal(await s.get('user', 'a'), 3); await rollback(s, 0); assert.equal(await s.get('user', 'a'), 1); assert.equal(await s.get('meta', 'schema'), 0)
  await s.batch([{ store: 'meta', key: 'schema', value: 9 }]); await assert.rejects(migrate(s, steps), { code: 'schema_newer' })
})

const reply = (status, body, headers = {}) => ({ ok: status === 200, status, headers: { get: k => headers[k] ?? null }, text: async () => JSON.stringify(body) })
test('network: backs off on 429 and 500, obeys Retry-After, gives up on 404', async () => {
  const waits = [], answers = [reply(500), reply(429, null, { 'retry-after': '7' }), reply(200, { ok: 1 })], c = createClient({ fetch: async () => answers.shift(), wait: async ms => { waits.push(ms) }, random: () => 0.5, gap: 0, now: () => 0 })
  assert.deepEqual(await c.get('x'), { ok: 1 }); assert.deepEqual(waits, [1000, 7000]); assert.equal(c.stats.retries, 2)
  let calls = 0; const d = createClient({ fetch: async () => { calls++; return reply(404) }, wait: async () => {}, gap: 0 }); await assert.rejects(d.get('x'), { code: 'not_found' }); assert.equal(calls, 1)
})
test('network: requests keep their distance', async () => { let t = 0; const at = [], c = createClient({ fetch: async () => { at.push(t); return reply(200, 1) }, now: () => t, wait: async ms => { t += ms }, gap: 300 }); await Promise.all([c.get('a'), c.get('b'), c.get('c')]); assert.deepEqual(at, [0, 300, 600]) })

/** A pretend stats.fm with `plays` plays, one every `step` ms. */
function fakeFm({ plays = 900, step = 8 * 36e5, from = Date.UTC(2021, 0, 3), breakAt = Infinity } = {}) {
  let calls = 0; const all = Array.from({ length: plays }, (_, i) => ({ id: 'e' + i, endTime: new Date(from + i * step).toISOString(), playedMs: 1e5, trackId: i % 30, albumId: i % 10, artistIds: [i % 12, 50], trackName: 'T' + (i % 30) }))
  return { state: { get calls() { return calls } }, fetch: async url => {
    if (++calls === breakAt) throw Error('cable pulled')
    const u = new URL(url), q = u.searchParams, ids = q.get('ids')?.split(',').map(Number)
    if (u.pathname.endsWith('/stats')) return reply(200, { items: { count: plays, durationMs: plays * 1e5 } })
    if (u.pathname.endsWith('/tracks/list')) return reply(200, { items: ids.filter(i => i !== 3).map(id => ({ id, name: 'Track ' + id, durationMs: 2e5, externalIds: { spotify: [String(id).padStart(22, 't')] } })) })
    if (u.pathname.endsWith('/list')) return reply(200, { items: ids.map(id => ({ id, name: 'N' + id, spotifyPopularity: 40, genres: ['x'], externalIds: { spotify: [String(id).padStart(22, 'a')] } })) })
    if (q.get('order') === 'asc') return reply(200, { items: all.slice(0, 1) })
    const a = +q.get('after'), b = +q.get('before'); return reply(200, { items: all.filter(x => Date.parse(x.endTime) >= a && Date.parse(x.endTime) < b).reverse().slice(0, +q.get('limit')) })
  } }
}
const engineWith = (fm, store = new MemoryStore()) => Engine.open({ store, now: () => Date.UTC(2021, 11, 1), client: createClient({ fetch: fm.fetch, gap: 0, wait: async () => {}, tries: 1 }) })

test('history import: every play arrives once, details are filled in, a missing song stays unknown', async () => {
  const e = await engineWith(fakeFm()), j = await e.jobs.start('history', { user: 'u' }), r = await e.jobs.wait(j.id)
  assert.equal(r.state, 'done', JSON.stringify(r.error)); assert.equal(e.table.n, 900); assert.equal(r.result.have, r.result.expected)
  const d = await e.jobs.start('details'); assert.equal((await e.jobs.wait(d.id)).state, 'done'); assert.ok(e.dict.artists.rows.every(a => a.n === 'N' + a.f)); assert.equal(e.dict.tracks.rows.find(t => t.f === 3).d, undefined); assert.equal(e.dict.tracks.rows.find(t => t.f === 3).x, 2)
  const c = await e.completeness(); assert.equal(c.sources['stats.fm'].plays, 900); assert.ok(c.known.songLengths < 1 && c.known.songLengths > 0.9)
})
test('an import cut off by a crash carries on after a restart without losing or doubling anything', async () => {
  const store = new MemoryStore(), a = await engineWith(fakeFm({ breakAt: 5 }), store), j = await a.jobs.start('history', { user: 'u' }), r = await a.jobs.wait(j.id)
  assert.equal(r.state, 'failed'); assert.equal(r.error.code, 'network'); assert.ok(a.table.n > 0 && a.table.n < 900)
  await store.batch([{ store: 'jobs', key: j.id, value: { ...r, state: 'running' } }])               // as if the app had been killed
  const b = await engineWith(fakeFm(), store); assert.equal(b.interrupted.length, 1); assert.equal(b.table.n, a.table.n)
  await b.jobs.resume(j.id); assert.equal((await b.jobs.wait(j.id)).state, 'done'); assert.equal(b.table.n, 900); assert.equal(new Set(b.table.end).size, 900)
})
test('a failed save changes neither the stored nor the loaded history', async () => {
  const store = new MemoryStore(), e = await engineWith(fakeFm(), store); store.failAfter = store.writes + 4
  const r = await e.jobs.wait((await e.jobs.start('history', { user: 'u' })).id); assert.equal(r.state, 'failed'); assert.equal(r.error.code, 'storage')
  store.failAfter = Infinity; const again = await engineWith(fakeFm(), store); assert.equal(again.table.n, e.table.n)
})
test('pause, resume and cancel', async () => {
  const e = await engineWith(fakeFm()), j = await e.jobs.start('history', { user: 'u' }); const p = await e.jobs.pause(j.id); assert.equal(p.state, 'paused')
  await e.jobs.resume(j.id); assert.equal((await e.jobs.wait(j.id)).state, 'done'); await assert.rejects(e.jobs.resume(j.id), { code: 'job_over' })
  const k = await e.jobs.start('history', { user: 'u' }); assert.equal((await e.jobs.cancel(k.id)).state, 'cancelled'); assert.equal(e.table.n, 900)
})
test('a month with too many plays for one page is split', async () => { const fm = fakeFm({ plays: 14000, step: 1e5 }), e = await engineWith(fm), r = await e.jobs.wait((await e.jobs.start('history', { user: 'u' })).id); assert.equal(r.state, 'done'); assert.equal(e.table.n, 14000) })

const line = (i, extra = {}) => ({ ts: new Date(Date.UTC(2020, 5, 1) + i * 2e5).toISOString(), ms_played: 180000, master_metadata_track_name: 'S' + i % 5, master_metadata_album_artist_name: 'A', master_metadata_album_album_name: 'L', spotify_track_uri: 'spotify:track:' + String(i % 5).padStart(22, '0'), skipped: i % 2 === 0, shuffle: true, offline: false, ...extra })
test('Spotify files: both formats, podcasts counted, nonsense refused', () => {
  const r = parseHistory(JSON.stringify([line(0), line(1, { master_metadata_track_name: null, episode_name: 'Pod' }), { nothing: 1 }])); assert.equal(r.rows.length, 1); assert.deepEqual(r.left, { podcast: 1, unusable: 1 }); assert.equal(r.rows[0].fl, FLAG.skipped | FLAG.shuffle)
  const o = parseHistory(JSON.stringify([{ endTime: '2020-06-01 10:30', artistName: 'A', trackName: 'S', msPlayed: 5 }])); assert.equal(o.rows[0].end, Date.UTC(2020, 5, 1, 10, 30)); assert.throws(() => parseHistory('{'), { code: 'bad_file' }); assert.throws(() => parseHistory('[{"a":1}]'), { code: 'bad_file' })
  assert.ok(isHistoryFile('x/Streaming_History_Audio_2020_1.json') && isHistoryFile('endsong_3.json') && !isHistoryFile('Playlist1.json'))
})
test('file import runs in parts, cleans up after itself, and importing again adds nothing', async () => {
  const store = new MemoryStore(), e = await Engine.open({ store }), file = { name: 'endsong_0.json', text: JSON.stringify(Array.from({ length: 45000 }, (_, i) => line(i))) }, r = await e.jobs.wait((await e.importFiles([file])).id)
  assert.equal(r.state, 'done', JSON.stringify(r.error)); assert.equal(e.table.n, 45000); assert.equal((await store.keys('derived', 'import:')).length, 0); assert.equal(e.dict.tracks.rows.length, 5); assert.equal(e.dict.artists.rows.length, 1)
  assert.equal((await e.jobs.wait((await e.importFiles([file])).id)).result.added, 0); assert.equal(e.table.n, 45000)
})
test('zip files are read without any library', async () => {
  const { deflateRawSync } = await import('node:zlib'), text = Buffer.from('[1]'), z = deflateRawSync(text), name = Buffer.from('a/endsong_0.json'), local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(name.length, 26)
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(3, 24); c.writeUInt16LE(name.length, 28); const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(30 + name.length + z.length, 16)
  const all = Buffer.concat([local, name, z, c, name, e]), out = await unzip(all.buffer.slice(all.byteOffset, all.byteOffset + all.length), isHistoryFile); assert.deepEqual(out, [{ name: 'a/endsong_0.json', text: '[1]' }])
})
test('playing log is added once', async () => { const e = await Engine.open({ store: new MemoryStore() }), plays = [[1.6e9, 'spotify:track:' + '1'.repeat(22), 'S', 'A', 'spotify:artist:' + '2'.repeat(22)]]; assert.equal((await e.addLog(plays)).added, 1); assert.equal((await e.addLog(plays)).added, 0); assert.equal(e.table.row(0).ms, null) })

test('local days follow the clock change', () => {
  const change = Date.UTC(2021, 2, 14, 10), c = new LocalClock(Date.UTC(2021, 0, 1), Date.UTC(2021, 11, 1), t => (t < change ? -8 : -7) * 36e5)
  assert.equal(dayName(c.day(Date.UTC(2021, 2, 14, 7, 59))), '2021-03-13'); assert.equal(dayName(c.day(Date.UTC(2021, 2, 14, 8, 0))), '2021-03-14'); assert.equal(c.hour(change - 1), 1); assert.equal(c.hour(change), 3); assert.equal(c.hour(change - 1), 1)
})
test('periods', () => { const now = new Date(2026, 5, 15, 12).getTime(), p = k => resolvePeriod(k, now); assert.equal(p({ kind: '7d' }).to - p({ kind: '7d' }).from, 7 * DAY); assert.equal(p({ kind: 'year', year: 2024 }).from, new Date(2024, 0, 1).getTime()); assert.equal(p({ kind: 'month', month: '2024-02' }).to, new Date(2024, 2, 1).getTime()); assert.equal(p({ kind: 'custom', from: '2024-01-01', to: '2024-01-01' }).to, new Date(2024, 0, 2).getTime()); assert.equal(p().from, -Infinity) })
test('cache is bounded and keyed by data revision', async () => { const l = new LRU(2); l.set('a', 1); l.set('b', 2); l.get('a'); l.set('c', 3); assert.equal(l.get('b'), undefined); assert.equal(l.get('a'), 1); const e = await Engine.open({ store: new MemoryStore() }); let n = 0; e.cached('q', () => ++n); e.cached('q', () => ++n); assert.equal(n, 1); e.commit(); e.cached('q', () => ++n); assert.equal(n, 2) })

test('backup: comes back identical, refuses damage and strangers', async () => {
  const { exportBackup, restoreBackup } = await import('../src/core/backup.mjs'), store = new MemoryStore(), e = await engineWith(fakeFm(), store); await e.jobs.wait((await e.jobs.start('history', { user: 'u' })).id); await store.batch([{ store: 'user', key: 'era:1', value: { name: 'Mine' } }])
  const file = await exportBackup(store), other = new MemoryStore(); await other.batch([{ store: 'user', key: 'old', value: 1 }]); await restoreBackup(other, file); const f = await engineWith(fakeFm(), other)
  assert.deepEqual([...f.table.end], [...e.table.end]); assert.deepEqual([...f.table.ms], [...e.table.ms]); assert.deepEqual(f.dict.tracks.rows, e.dict.tracks.rows); assert.deepEqual(await other.get('user', 'era:1'), { name: 'Mine' }); assert.equal(await other.get('user', 'old'), undefined)
  await assert.rejects(restoreBackup(other, new Uint8Array([1, 2, 3])), { code: 'bad_backup' }); assert.equal(f.table.n, 900)
})

test('the real migrations run in order on old data', async () => { const { MIGRATIONS } = await import('../src/core/engine.mjs'), s = new MemoryStore(); await s.batch([{ store: 'meta', key: 'schema', value: 1 }, { store: 'dict', key: 'artists:000000', value: [{ n: 'A', s: [], p: -1 }, { n: 'Unknown track name', s: [], p: 50 }] }]); await migrate(s, MIGRATIONS); assert.deepEqual((await s.get('dict', 'artists:000000')).map(r => [r.n, r.p]), [['A', null], [null, 50]]); await rollback(s, 1); assert.deepEqual((await s.get('dict', 'artists:000000')).map(r => [r.n, r.p]), [['A', -1], ['Unknown track name', 50]]) })
test('unused details leave memory but not the disk; old data is moved over', async () => {
  const { MIGRATIONS } = await import('../src/core/engine.mjs'), s = new MemoryStore(); await s.batch([{ store: 'meta', key: 'schema', value: 3 }, { store: 'dict', key: 'albums:000001', value: [{ n: 'L', s: [], lb: 'Label', tt: 9 }, { n: 'M', s: [] }] }]); await migrate(s, MIGRATIONS)
  assert.deepEqual(await s.get('dict', 'albums:000001'), [{ n: 'L', s: [] }, { n: 'M', s: [] }]); assert.deepEqual(await s.get('dict', 'extra:albums:000001'), { 1000: { lb: 'Label', tt: 9 } }); assert.equal((await Dictionaries.load(s)).albums.rows.length, 2)
  const e = await engineWith(fakeFm(), new MemoryStore()); await e.jobs.wait((await e.jobs.start('history', { user: 'u' })).id); await e.jobs.wait((await e.jobs.start('details')).id); assert.ok(e.dict.artists.rows.every(r => !('g' in r))); assert.deepEqual(Object.values(await e.store.get('dict', 'extra:artists:000000'))[0].g, ['x'])
})
test('lookup tables are rebuilt after trimming and stay right when rows are added', () => { const d = new Dictionaries(), a = d.artists.upsert({ f: 1, n: 'A', s: ['x'] }); d.trim(); assert.equal(d.artists.bySpotify.get('x'), a); const b = d.artists.upsert({ f: 2, n: 'B', s: ['y'] }); assert.equal(d.artists.byFm.get(2), b); assert.equal(d.artists.byName.get('b'), b); d.trim(); assert.equal(d.artists.upsert({ f: 1, s: ['z'] }), a); assert.equal(d.artists.bySpotify.get('z'), a); assert.equal(d.artists.idCount, 3) })
