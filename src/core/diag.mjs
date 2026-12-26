/**
 * Diagnostic snapshots: what the app is doing, without who is using it. Everything passes through redact() on the way out.
 */
export const DIAG_VERSION = 1

const SECRET_KEY = /pass(word|wd)?$|secret|token|cookie|authori[sz]ation|api[-_]?key|private[-_]?key|credential|session[-_]?id|bearer|^key$|^auth$/i
const PERSONAL_KEY = /^(user(name|id)?|e-?mail|display_?name|profile|account|address|phone|device_?name|uid|names?|files?)$/i
const RULES = [
  [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [hidden]'], [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[token]'], [/\b(sk|pk|ghp|gho|xox[abp]|AKIA)[-_]?[A-Za-z0-9_-]{12,}/g, '[token]'],
  [/([?&](?:[\w-]*(?:token|key|secret|sig|auth|code|password))=)[^&\s"']+/gi, '$1[hidden]'], [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]'], [/(\/Users\/|\/home\/|[A-Z]:\\Users\\)[^/\\\s"']+/g, '$1[user]'], [/(\/users\/)[^/?\s"']+/g, '$1[user]'],
  [/spotify:user:[^:\s"']+/g, 'spotify:user:[user]'], [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, m => m.startsWith('127.') ? m : '[ip]'], [/\b[0-9a-f]{40,}\b/gi, '[token]'],
]
export const redactText = s => RULES.reduce((t, [r, to]) => t.replace(r, to), s)

/** Deep copy with secrets and personal details hidden, long text cut, and loops and depth bounded. */
export function redact(v, { depth = 8, max = 2000 } = {}, seen = new WeakSet(), key = '') {
  if (typeof v === 'string') { const t = redactText(v); return t.length > max ? t.slice(0, max) + `… (${t.length - max} more characters)` : t }
  if (v === null || typeof v !== 'object') return typeof v === 'function' || typeof v === 'symbol' ? undefined : typeof v === 'bigint' ? String(v) : v
  if (seen.has(v)) return '[repeated]'
  if (depth <= 0) return '[deeper]'
  seen.add(v)
  if (v instanceof Error) return { name: v.name, code: v.code, message: redactText(v.message), stack: redactText(String(v.stack ?? '')).split('\n').slice(0, 8).join('\n') }
  if (ArrayBuffer.isView(v)) return `[${v.constructor.name} of ${v.length}]`
  if (Array.isArray(v)) return v.slice(0, 200).map(x => redact(x, { depth: depth - 1, max }, seen))
  const out = {}
  for (const [k, x] of Object.entries(v instanceof Map ? Object.fromEntries(v) : v)) out[k] = SECRET_KEY.test(k) ? '[hidden]' : PERSONAL_KEY.test(k) && x !== null && typeof x !== 'number' && typeof x !== 'boolean' ? '[personal]' : redact(x, { depth: depth - 1, max }, seen, k)
  return out
}

/** A list that keeps only the newest entries. */
export class Ring { constructor(max) { this.max = max; this.items = [] } push(x) { this.items.push(x); if (this.items.length > this.max) this.items.splice(0, this.items.length - this.max) } }

/** What changed between two snapshots, as [path, before, after]. Small wobbles in numbers (under 2%) are ignored. */
export function diffSnapshots(a, b, path = '', out = []) {
  if (Object.is(a, b)) return out
  const obj = x => x !== null && typeof x === 'object'
  if (obj(a) && obj(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (out.length < 500) diffSnapshots(a[k], b[k], path ? `${path}.${k}` : k, out); return out }
  if (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= Math.abs(a) * 0.02) return out
  if (!['made', 'uptimeMs'].includes(path)) out.push([path, a, b])
  return out
}

/** Problems a snapshot shows, most serious first. Each says what was seen, so it can be checked. */
export function findProblems(s) {
  const out = [], add = (level, what, seen) => out.push({ level, what, seen })
  for (const j of s.jobs ?? []) { if (j.state === 'failed') add('error', `The ${j.type} job failed`, j.error?.message ?? j.error?.code); if (j.state === 'interrupted') add('warning', `The ${j.type} job was cut off and can be resumed`, `${j.done} of ${j.total}`) }
  for (const c of s.integrity?.failed ?? []) add('error', 'The database check failed', c)
  if (s.worker && !s.worker.alive && s.worker.error) add('error', 'The background worker stopped', s.worker.error)
  if (s.perf?.frameP95 > 34) add('warning', 'Drawing is slow', `95% of frames within ${s.perf.frameP95.toFixed(0)} ms`)
  if (s.perf?.longTasks > 10) add('warning', 'The interface froze several times', `${s.perf.longTasks} pauses over 50 ms`)
  if (s.network?.failures) add('warning', 'Requests failed', `${s.network.failures} of ${s.network.requests}, last ${s.network.lastError}`)
  if (s.memory?.usedMb > 1500) add('warning', 'Memory use is high', `${Math.round(s.memory.usedMb)} MB`)
  for (const e of (s.errors ?? []).slice(-3)) add('info', 'Recent error', e.message)
  return out
}

/** Every row the history points to must exist, times must be in order, and stored parts must match what is loaded. */
export function checkIntegrity({ table, dict }, stored) {
  const failed = [], T = dict.tracks.rows, check = (ok, what) => { if (!ok && failed.length < 50) failed.push(what) }
  let order = 0, orphan = 0, badTime = 0
  for (let i = 0; i < table.n; i++) { if (i && table.end[i] < table.end[i - 1]) order++; if (table.tr[i] >= T.length) orphan++; if (!(table.end[i] > 1e12 && table.end[i] < 4e12)) badTime++ }
  check(!order, `${order} plays are out of order`); check(!orphan, `${orphan} plays point to a song that does not exist`); check(!badTime, `${badTime} plays have an impossible date`)
  let links = 0
  for (const t of T) { for (const a of t.ar ?? []) if (a >= dict.artists.rows.length) links++; if (t.al != null && t.al >= dict.albums.rows.length) links++ }
  check(!links, `${links} songs point to a missing artist or album`)
  if (stored) { check(stored.plays === table.n, `${stored.plays} plays are stored but ${table.n} are loaded`); check(stored.songs === T.length, `${stored.songs} songs are stored but ${T.length} are loaded`) }
  return { ok: !failed.length, failed, plays: table.n, songs: T.length }
}
