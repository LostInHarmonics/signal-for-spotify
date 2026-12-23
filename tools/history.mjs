// node tools/history.mjs sync <stats.fm user> | backup <file>
// Runs the real engine outside Spotify, with its data in private/history.bin (never committed). Safe to stop and run again: it resumes.
import fs from 'node:fs'
import v8 from 'node:v8'
import { MemoryStore } from '../src/core/store.mjs'
import { Engine } from '../src/core/engine.mjs'
import { exportBackup } from '../src/core/backup.mjs'

const FILE = 'private/history.bin'
export async function openLocal(options = {}) {
  const store = new MemoryStore()
  if (fs.existsSync(FILE)) store.data = v8.deserialize(fs.readFileSync(FILE))
  let packed
  const packedGenres = async () => { if (!packed) { const g = JSON.parse(fs.readFileSync('private/kept/ga/en.json')); const slug = new Map(JSON.parse(fs.readFileSync('private/genre-meta.json')).map(r => [r[8], r[7]])); packed = new Map(g.genres.filter(x => x[6] != null).map(x => [slug.get(x[5]), x[6]])) } return packed }
  return { store, engine: await Engine.open({ store, packedGenres, ...options }), save: () => { fs.writeFileSync(FILE + '.tmp', v8.serialize(store.data)); fs.renameSync(FILE + '.tmp', FILE) } }
}
if (process.argv[1]?.endsWith('history.mjs')) {
  const [, , cmd, arg] = process.argv
  let last = 0, save = () => {}
  const h = await openLocal({ emit: (kind, j) => { if (kind === 'job' && (Date.now() - last > 5000 || j.state !== 'running')) { last = Date.now(); console.log(j.type, j.state, `${j.done}/${j.total}`, j.note, j.error?.message ?? ''); save() } } })
  save = h.save
  if (cmd === 'sync') for (const type of ['history', 'details']) {
    const cut = (await h.engine.jobs.list()).find(j => j.type === type && ['interrupted', 'failed', 'paused'].includes(j.state))
    const j = cut ? await h.engine.jobs.resume(cut.id) : await h.engine.jobs.start(type, { user: arg }), r = await h.engine.jobs.wait(j.id)
    console.log(type, JSON.stringify(r.result), JSON.stringify(h.engine.client.stats)); if (r.state !== 'done') break
  }
  if (cmd === 'backup') fs.writeFileSync(arg, await exportBackup(h.store))
  h.save()
}
