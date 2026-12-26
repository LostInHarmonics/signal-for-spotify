/**
 * Samples, interpolations and covers from MusicBrainz, a public database anyone can edit. Asked only when you press the button; it is sent nothing but the recording's public ISRC code.
 * Missing entries mean nobody has written them down, not that there is no sample.
 */
const ROOT = 'https://musicbrainz.org/ws/2/', by = x => (x?.['artist-credit'] ?? []).map(c => (c.name ?? c.artist?.name ?? '') + (c.joinphrase ?? '')).join('') || null
const KINDS = { 'samples material': ['samples', 'sampledBy'], 'mashes up': ['samples', 'sampledBy'], remix: ['remixOf', 'remixes'], 'music video': null, edit: ['editOf', 'edits'] }
/** Reads one recording's relations into plain lists. */
export function readRecording(r) {
  const out = { samples: [], sampledBy: [], remixOf: [], remixes: [], editOf: [], edits: [], works: [], cover: false }, add = (k, x) => { if (x && !out[k].some(y => y.id === x.id)) out[k].push(x) }
  for (const x of r?.relations ?? []) { const back = x.direction === 'backward', k = KINDS[x.type]; if (x.recording && k) add(k[back ? 1 : 0], { id: x.recording.id, n: x.recording.title, a: by(x.recording), how: x.attributes?.join(', ') || null }); if (x.work && x.type === 'performance') { add('works', { id: x.work.id, n: x.work.title }); if (x.attributes?.includes('cover')) out.cover = true } }
  return out
}
/** Songs this one was built from (interpolations, quotations), from its work. */
export function readWork(w) { const from = [], used = []; for (const x of w?.relations ?? []) if (x.work && /based on|quotation|other version|arrangement|revision/.test(x.type)) (x.direction === 'backward' ? used : from).push({ id: x.work.id, n: x.work.title, how: x.type, a: null }); const writers = [...new Set((w?.relations ?? []).filter(x => x.artist && /writer|composer|lyricist/.test(x.type)).map(x => x.artist.name))]; return { from, used, writers } }
export function createSamples({ fetch = globalThis.fetch.bind(globalThis), sleep = ms => new Promise(r => setTimeout(r, ms)), now = Date.now } = {}) {
  let next = 0; const seen = new Map()
  // MusicBrainz allows one question a second
  async function ask(path) { const wait = next - now(); next = Math.max(now(), next) + 1100; if (wait > 0) await sleep(wait); const r = await fetch(ROOT + path + (path.includes('?') ? '&' : '?') + 'fmt=json', { credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' } }); if (r.status === 404) return null; if (!r.ok) throw Error(r.status === 503 ? 'MusicBrainz is busy. Try again in a moment.' : `MusicBrainz answered ${r.status}`); return r.json() }
  return async function look(isrc) {
    if (!/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(isrc ?? '')) return null; if (seen.has(isrc)) return seen.get(isrc)
    const found = await ask(`isrc/${isrc}?inc=artist-credits`), rec = found?.recordings ?? []; if (!rec.length) { seen.set(isrc, { known: false }); return { known: false } }
    const all = { known: true, recordings: rec.length, link: `https://musicbrainz.org/recording/${rec[0].id}`, samples: [], sampledBy: [], remixOf: [], remixes: [], editOf: [], edits: [], from: [], used: [], writers: [], cover: false }, merge = (k, l) => { for (const x of l) if (!all[k].some(y => (y.id ?? y) === (x.id ?? x))) all[k].push(x) }, works = new Map()
    for (const x of rec.slice(0, 3)) { const r = readRecording(await ask(`recording/${x.id}?inc=artist-credits+recording-rels+work-rels`)); for (const k of ['samples', 'sampledBy', 'remixOf', 'remixes', 'editOf', 'edits']) merge(k, r[k]); all.cover ||= r.cover; for (const w of r.works) works.set(w.id, w) }
    for (const w of [...works.values()].slice(0, 2)) { const r = readWork(await ask(`work/${w.id}?inc=work-rels+artist-rels`)); merge('from', r.from); merge('used', r.used); merge('writers', r.writers) }
    seen.set(isrc, all); if (seen.size > 200) seen.delete(seen.keys().next().value); return all
  }
}
