import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
test('diagnostics server: lists tools, reads, compares, refuses paths, hides leaks, never crashes on nonsense', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sig-')), d = path.join(home, 'diagnostics'); fs.mkdirSync(d); const snap = o => JSON.stringify({ kind: 'signal-diagnostics', version: 1, engine: { plays: 5 }, jobs: [], errors: [], ...o })
  fs.writeFileSync(path.join(d, '2026-01-01.json'), snap()); fs.writeFileSync(path.join(d, 'latest.json'), snap({ engine: { plays: 9 }, note: 'Bearer abcdefghijkl', jobs: [{ type: 'history', state: 'failed', error: { message: 'no net' } }] })); fs.writeFileSync(path.join(home, 'secret.json'), '{"a":1}')
  const p = spawn('node', ['tools/mcp/server.mjs'], { env: { ...process.env, SIGNAL_HOME: home, SIGNAL_PORT: '1' } }), wait = new Map(); let buf = '', id = 0; p.stdout.on('data', x => { buf += x; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); wait.get(m.id)?.(m) } })
  const ask = (method, params) => new Promise(r => { wait.set(++id, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n') }), call = async (name, a) => { const r = (await ask('tools/call', { name, arguments: a })).result; return r.isError ? { err: r.content[0].text } : JSON.parse(r.content[0].text) }
  try {
    assert.equal((await ask('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name, 'signal-diagnostics'); assert.equal((await ask('tools/list')).result.tools.length, 5)
    const s = await call('signal_snapshot'); assert.equal(s.engine.plays, 9); assert.ok(!JSON.stringify(s).includes('abcdefghijkl')); assert.deepEqual(await call('signal_snapshot', { part: 'engine' }), { plays: 9 }); assert.deepEqual(await call('signal_snapshots'), ['2026-01-01'])
    assert.ok((await call('signal_compare', { before: '2026-01-01' })).some(x => x[0] === 'engine.plays' && x[2] === 9)); assert.equal((await call('signal_problems'))[0].level, 'error'); assert.ok((await call('signal_snapshot', { name: '../secret' })).err); assert.ok((await call('signal_refresh')).err)
    assert.equal((await ask('nope')).error.code, -32601); p.stdin.write('garbage\n'); assert.ok((await ask('ping')).result)
  } finally { p.kill() }
})
