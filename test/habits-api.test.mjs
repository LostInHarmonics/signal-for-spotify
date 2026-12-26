import test from 'node:test'
import assert from 'node:assert/strict'
import { Engine } from '../src/core/engine.mjs'
import { MemoryStore } from '../src/core/store.mjs'
import { createApi } from '../src/worker/api.mjs'
import { bigListener } from '../src/core/fixture-big.mjs'
import { describe } from '../src/core/sound.mjs'
import { rng } from '../src/core/rng.mjs'
const NOW = Date.UTC(2026, 0, 1), sid = i => ('t' + String(i).padStart(21, '0'))
async function make(plays, songs, artists) { const b = bigListener({ plays, songs, artists, genres: 200 }), store = new MemoryStore(), e = await Engine.open({ store, now: () => NOW }); e.dict = b.dict; e.table = b.table; e.loadGenres = async () => ({ ...b.genres, meta: Array.from({ length: 200 }, (_, i) => ['genre ' + i, 1, 1, 1, '#fff', null, null, 'g' + i, null, i]), artists, scanned: 200 }); return { e, api: createApi(e), store } }
const song = seed => { const r = rng(seed), segments = Array.from({ length: 400 }, (_, i) => ({ start: i * 0.5, duration: 0.5, loudness_start: -20, loudness_max: -6 - r() * 4, loudness_max_time: 0, timbre: Array.from({ length: 12 }, (_, k) => (seed % 3) * 20 * Math.sin(k + seed % 3) + (r() - 0.5) * 20), pitches: Array.from({ length: 12 }, () => r()) })); return { track: { key: seed % 12, mode: 1, loudness: -8, duration: 200 }, beats: Array.from({ length: 400 }, (_, i) => ({ start: i * 0.5, duration: 0.5 })), segments } }
test('every new request answers with names, and nothing is made up when data is missing', async () => {
  const { api, store } = await make(20000, 1500, 400)
  const sk = await api.habitSkips({}); assert.ok(sk.known > 19000 && sk.usual > 0 && sk.usual < 1); assert.ok(sk.songs.every(s => s.n && s.left <= s.plays)); const at = await api.attachment(); assert.ok(at.songs + at.never > 0); assert.ok(at.slow.every(s => s.n))
  for (const by of ['hours', 'week', 'seasons']) for (const what of ['artists', 'songs', 'genres']) { const t = await api.times({ by, what }); assert.equal(Math.round(t.reduce((s, x) => s + x.plays, 0)), 20000); assert.ok(t.every(x => x.sound === null)); assert.ok(t.every(x => x.list.every(q => q.n))) }
  const dr = await api.driftFrom({ at: '2015-06-15' }); assert.ok(dr.length === 192 || dr.length === 193); assert.ok(dr.every(m => m.value === null || (m.value >= 0 && m.value <= 1))); await assert.rejects(api.driftFrom({ at: '1990-01-01' }), /isn’t enough/)
  const cb = await api.comebacks(); assert.ok(cb.check.auc > 0.4 && cb.songs[0].n); const g = await api.graph({ kind: 'collab', limit: 200 }); assert.ok(g.nodes.length > 20 && g.edges.length > 10 && g.nodes.every(n => n.n))
  const seq = api.sequence({ songs: [[0, 120], [7, 121], [2, 122], [9, 123], [4, 124]].map(([key, bpm], i) => ({ key, mode: 1, bpm, energy: 0.5 + i / 20 })) }); assert.ok(seq.share > 0.9); assert.equal(seq.steps.length, 4); assert.equal(api.sequence({ songs: Array(5).fill({ key: null, bpm: null, energy: null }) }).share, undefined)
  const long = 2e5, list = [...Array(3).fill([sid(1), 0, 2e5, long]), ...Array(5).fill([sid(1), 5e4, 8e4, long]), [sid(2), 0, 1e5, long]]; assert.equal(await api.putPasses({ list }), 2); assert.equal((await api.passes({ id: sid(1) })).again[0].times, 8); const rp = await api.replayedSongs(); assert.equal(rp.songs, 2); assert.equal(rp.list.length, 1); assert.equal(rp.list[0].n, 'Song 1'); await api.putPasses({ list: [[sid(1), 5e4, 8e4, long]] }); assert.equal((await api.passes({ id: sid(1) })).again[0].times, 9)
  const none = await api.ask({ text: 'sad songs' }); assert.equal(none.total, 0); assert.ok(none.blind > 1000)
  await api.putAudio({ found: Array.from({ length: 1500 }, (_, i) => [sid(i), { key: i % 12, mode: i % 2, bpm: 80 + i % 80, energy: (i % 10) / 10, valence: (i % 7) / 7, acoustic: 0, instrumental: 0, live: 0, dance: 0.5, loud: -8 }]) })
  const q = await api.ask({ text: '10 sad fast songs not by Artist 3' }); assert.deepEqual(q.chips.sort(), ['fast', 'not by Artist 3', 'sad']); assert.equal(q.songs.length, 10); assert.ok(q.total > 10); const y = await api.ask({ text: 'most played songs I played in march 2020' }); assert.ok(y.total > 5 && y.songs.every((s, i) => !i || y.songs[i - 1].plays >= s.plays)); const like = await api.ask({ text: 'songs like Artist 5' }); assert.ok(Array.isArray(like.songs)); assert.deepEqual((await api.ask({ text: 'flurb' })).unknown, ['flurb'])
  assert.ok((await api.times({ by: 'hours' })).every(x => x.sound.bpm > 80))
  await assert.rejects(api.similarPart({ id: sid(1), d: describe(song(1)) }), /sections/); await api.putSections({ found: Array.from({ length: 60 }, (_, i) => [sid(i), [{ from: 0, to: 50, d: describe(song(i)) }, { from: 50, to: 100, d: describe(song(i + 1)) }]]) }); assert.equal(await api.sectionStatus(), 60); const p = await api.similarPart({ id: sid(3), d: describe(song(3)), limit: 10 }); assert.equal(p.songs.length, 10); assert.ok(p.songs.every(s => s.id !== sid(3) && s.to > s.from && s.score <= 1)); assert.deepEqual((await api.soundTodo({ sections: true, limit: 100 })).ids.filter(x => +x.slice(1) < 60), []); assert.ok(await api.slim())
  assert.equal((await store.keys('user', 'pass:')).length, 2)
})
