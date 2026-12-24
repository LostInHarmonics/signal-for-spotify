import { describe, describeSections } from '../core/sound.mjs'

/**
 * Reads Spotify's analysis of many songs, slowly enough not to be a burden, and keeps only the few numbers made from each. Goes on while you do something else;
 * stopping or quitting loses at most the last few songs, because what is done is found again from what is saved.
 */
export function createScan({ analysis, call, sleep = ms => new Promise(r => setTimeout(r, ms)), now = Date.now, tell = () => {}, width = 3, gap = 380 }) {
  let run = null; const last = { state: 'idle', done: 0, total: 0, none: 0, failed: 0, note: '' }
  const say = p => { Object.assign(last, p); tell({ ...last }) }
  async function one(id, abort, sections) {
    for (let tries = 0; !abort.aborted; tries++) {
      try { const a = await analysis(id); return [id, describe(a), sections ? describeSections(a) : null] } catch (e) {
        const s = e?.status ?? e?.statusCode; if (s === 404) return [id, null]                      // Spotify has none for this song: remembered, so it isn't asked again
        if (s === 429 && tries < 4) { const wait = Math.min(120, +(e.headers?.['retry-after'] ?? 0) || 15 * 2 ** tries); say({ note: `Spotify asked for a pause of ${wait} s` }); await sleep(wait * 1000); say({ note: '' }); continue }
        return null
      }
    }
    return null
  }
  return {
    status: () => ({ ...last }),
    /** One song right now, for the page that shows it. */
    async song(id) { const a = await analysis(id).catch(e => { if ((e?.status ?? e?.statusCode) === 404) return null; throw e }), d = a ? describe(a) : null; await call('putSound', { found: [[id, d]] }); return { analysis: a, sound: d } },
    async start({ source = 'top', limit = 1000, sections = false } = {}) {
      if (run) return run.finished; const abort = new AbortController(), me = run = { abort }
      me.finished = (async () => {
        try {
          const todo = await call('soundTodo', { source, limit, sections }); say({ state: 'running', done: 0, total: todo.ids.length, none: 0, failed: 0, note: '', before: todo.done, unlinked: todo.unlinked }); let i = 0, bad = 0, found = []
          const flush = async () => { const f = found; found = []; if (f.length) { await call('putSound', { found: f.map(x => [x[0], x[1]]) }); if (sections) await call('putSections', { found: f.filter(x => x[1]).map(x => [x[0], x[2]]) }) } }
          await Promise.all(Array.from({ length: width }, async () => {
            while (i < todo.ids.length && !abort.signal.aborted && bad < 12) {
              const t = now(), r = await one(todo.ids[i++], abort.signal, sections); if (abort.signal.aborted) return
              if (!r) { bad++; say({ failed: last.failed + 1, done: last.done + 1 }); await sleep(1500); continue } bad = 0; found.push(r); say({ done: last.done + 1, none: last.none + (r[1] ? 0 : 1) }); if (found.length >= 25) await flush()
              const left = gap - (now() - t); if (left > 0) await sleep(left)
            }
          })); await flush(); say(abort.signal.aborted ? { state: 'paused' } : bad >= 12 ? { state: 'failed', note: 'Spotify stopped answering. Try again later; what was read is kept.' } : { state: 'done' })
        } catch (e) { say({ state: 'failed', note: e?.message ?? 'That didn’t work' }) } finally { if (run === me) run = null }
      })(); return me.finished
    },
    stop() { run?.abort.abort(); return run?.finished },
  }
}
