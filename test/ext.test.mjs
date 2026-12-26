import test from 'node:test'
import assert from 'node:assert/strict'
import { createState } from '../src/ext/state.mjs'
import { createRpc } from '../src/ext/rpc.mjs'
const disk = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), m } }
test('state: saved, restored after a restart, only real changes are announced, nobody left listening', () => {
  const d = disk(), a = createState({ storage: d, defaults: { period: { kind: 'lifetime' }, list: [] } }); let n = 0; const off = a.on('period', () => n++); a.set('period', { kind: '30d' }); a.set('period', { kind: '30d' }); assert.equal(n, 1); off(); a.set('period', { kind: '7d' }); assert.equal(n, 1); assert.equal(a.count(), 0)
  const b = createState({ storage: d, defaults: { list: [] } }); assert.deepEqual(b.get('period'), { kind: '7d' }); b.get('list').push(1); assert.deepEqual(createState({ storage: d, defaults: { list: [] } }).get('list'), []); d.m.set('sig2:bad', '{oops'); assert.equal(b.get('bad'), undefined)
})
test('state keeps working when storage is full', () => { const s = createState({ storage: { getItem: () => null, setItem: () => { throw Error('full') } } }); s.set('x', 1); assert.equal(s.get('x'), 1) })
const fake = () => { const w = { sent: [], postMessage(m) { w.sent.push(m) }, terminate() { w.dead = true } }; return w }
test('worker link: answers, errors, progress, stop, crash and idle shutdown', async () => {
  const made = [], timers = [], r = createRpc({ spawn: () => { const w = fake(); made.push(w); return w }, setTimer: f => { timers.push(f); return timers.length }, clearTimer: i => { timers[i - 1] = null } }), say = m => made.at(-1).onmessage({ data: m })
  let seen; const a = r.call('x', 1, { progress: p => seen = p }); say({ id: 1, progress: 5 }); say({ id: 1, ok: true, value: 7, ms: 3 }); assert.equal(await a, 7); assert.equal(seen, 5)
  const b = r.call('y'); say({ id: 2, ok: false, error: { code: 'bad' } }); await assert.rejects(b, { code: 'bad' }); const stop = new AbortController(), c = r.call('z', 0, { signal: stop.signal }); stop.abort(); assert.deepEqual(made[0].sent.at(-1), { stop: 3 }); say({ id: 3, ok: false, error: { code: 'cancelled' } }); await assert.rejects(c)
  timers.filter(Boolean).at(-1)(); assert.ok(made[0].dead); assert.equal(r.info().alive, false); const d = r.call('q'); assert.equal(made.length, 2); made[1].onerror({ message: 'boom' }); await assert.rejects(d, { code: 'worker_stopped' }); assert.equal(r.info().waiting, 0); assert.equal(r.info().error, 'boom')
  const e = r.call('again'); say({ event: 'job', data: { state: 'running' } }); say({ id: 5, ok: true, value: 1, ms: 1 }); await e; assert.equal(timers.filter(Boolean).length <= 1, true); assert.equal(r.info().jobsRunning, true)
})
test('worker link: a visible page keeps the engine awake; leaving lets it sleep', async () => { const timers = [], w = fake(), r = createRpc({ spawn: () => w, setTimer: f => timers.push(f), clearTimer: i => { if (i) timers[i - 1] = null } }); r.hold(true); const a = r.call('x'); w.onmessage({ data: { id: 1, ok: true, value: 1, ms: 1 } }); await a; assert.equal(timers.filter(Boolean).length, 0); r.hold(false); timers.filter(Boolean).at(-1)(); assert.ok(w.dead) })

test('panels that want the same analysis at once share it, and a refused duplicate is tried again', async () => {
  const { createSpotify } = await import('../src/ext/spotify.mjs'); let sent = 0, refuse = 2; const b = { withHost: () => b, withPath: () => b, withQueryParameters: () => b, send: async () => { sent++; await null; if (refuse-- > 0) throw Error('DUPLICATE_REQUEST_ERROR: Already sent this request'); return { body: { track: 1 } } } }, s = createSpotify({ RequestBuilder: { build: () => b } }, { sleep: async () => {} })
  const all = await Promise.all([s.analysis('a'), s.analysis('a'), s.analysis('a')]); assert.ok(all.every(x => x.track === 1)); assert.equal(sent, 3); assert.equal(s.stats.analysis.failed, 0); await s.analysis('a'); assert.equal(sent, 4)
  b.send = async () => { throw Object.assign(Error('gone'), { status: 404 }) }; await assert.rejects(s.analysis('b'), /gone/); assert.equal(s.stats.analysis.failed, 1)
})
