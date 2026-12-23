import { SigError } from './errors.mjs'
import { STORES } from './store.mjs'

/**
 * One file with everything that can't be worked out again: history, names, eras, notes and settings. Caches are left out.
 * Compressed JSON with a checksum. Typed arrays are stored as base64 with their type.
 */
export const BACKUP_VERSION = 1
const KEEP = ['meta', 'dict', 'events', 'user']
const TYPES = { Float64Array, Uint32Array, Uint16Array, Uint8Array }

const toB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s) }
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const pack = (k, v) => ArrayBuffer.isView(v) ? { $: v.constructor.name, b: toB64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) } : v
const unpack = (k, v) => { if (v?.$ && TYPES[v.$]) { const u = fromB64(v.b); return new TYPES[v.$](u.buffer) } return v }
const digest = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), b => b.toString(16).padStart(2, '0')).join('')
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())

export async function exportBackup(store, now = Date.now()) {
  const data = {}
  for (const s of KEEP) data[s] = await store.entries(s)
  const body = JSON.stringify(data, pack)
  return through(new TextEncoder().encode(JSON.stringify({ kind: 'signal-backup', version: BACKUP_VERSION, schema: (await store.get('meta', 'schema')) ?? 0, at: now, sum: await digest(body) }) + '\n' + body), new CompressionStream('gzip'))
}

export async function readBackup(bytes) {
  let text
  try { text = new TextDecoder().decode(await through(bytes, new DecompressionStream('gzip'))) } catch (e) { throw new SigError('bad_backup', 'This is not a Signal backup file', { cause: e }) }
  const cut = text.indexOf('\n'), body = text.slice(cut + 1)
  let head
  try { head = JSON.parse(text.slice(0, cut)) } catch (e) { throw new SigError('bad_backup', 'This is not a Signal backup file', { cause: e }) }
  if (head.kind !== 'signal-backup') throw new SigError('bad_backup', 'This is not a Signal backup file')
  if (head.version > BACKUP_VERSION) throw new SigError('backup_newer', 'This backup was made by a newer version')
  if (await digest(body) !== head.sum) throw new SigError('bad_backup', 'This backup is damaged: its checksum does not match')
  return { head, data: JSON.parse(body, unpack) }
}

/** Replaces the stored data in one all-or-nothing write. Caches are cleared because they describe the old data. */
export async function restoreBackup(store, bytes) {
  const { head, data } = await readBackup(bytes), ops = []
  for (const s of [...KEEP, 'jobs', 'derived']) { if (!STORES.includes(s)) continue; ops.push({ store: s, clear: true }) }
  for (const s of KEEP) for (const [key, value] of data[s] ?? []) ops.push({ store: s, key, value })
  await store.batch(ops)
  return head
}
