/**
 * Keeps Signal usable after something went wrong: remembers copies of the settings, notices starts that never got anywhere, and can go back.
 * storage: like localStorage. Your listening history isn't part of this; it has its own backup.
 */
const OURS = /^(signal|sig2|lab|everynoise|constellation|lyrics|dj|space|plugin):/, SKIP = /^(everynoise:heat|signal:boot|signal:copies|lab:open)$/, COPIES = 'signal:copies', BOOT = 'signal:boot'
export function createRecovery({ storage, now = Date.now, most = 6, room = 9e5, early = 3 }) {
  const read = (k, d) => { try { return JSON.parse(storage.getItem(k)) ?? d } catch { return d } }, keys = () => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(k => OURS.test(k) && !SKIP.test(k))
  const collect = () => Object.fromEntries(keys().sort().map(k => [k, storage.getItem(k)]).filter(([, v]) => v !== null && v.length < 6e4))
  const copies = () => { const l = read(COPIES, []); return Array.isArray(l) ? l.filter(c => c && typeof c.data === 'object' && c.data && Number.isFinite(c.at)) : [] }
  const write = l => { while (l.length) { const t = JSON.stringify(l); if (t.length <= room || l.length === 1) try { storage.setItem(COPIES, t); return true } catch { /* full: try with fewer */ } l = l.slice(1) } return false }
  /** Keeps a copy unless nothing changed since the last one. */
  function keep(why) { const data = collect(), l = copies(), last = l.at(-1); if (last && JSON.stringify(last.data) === JSON.stringify(data)) return false; return write([...l, { at: now(), why, data }].slice(-most)) }
  return {
    collect, copies, keep,
    /** Goes back to a copy. What was there before is kept first, so this can be undone. */
    restore(at) { const c = copies().find(x => x.at === at); if (!c) return false; keep('before going back'); for (const k of keys()) if (!(k in c.data) && (storage.getItem(k)?.length ?? 0) < 6e4) storage.removeItem(k); for (const [k, v] of Object.entries(c.data)) if (OURS.test(k) && !SKIP.test(k) && typeof v === 'string') storage.setItem(k, v); return true },
    /** Called once at every start. `failed`: how many starts in a row ended before Signal had run for a minute. */
    begin() { const b = read(BOOT, null), failed = b && b.open && !b.steady ? (b.failed ?? 0) + 1 : 0; storage.setItem(BOOT, JSON.stringify({ open: true, steady: false, at: now(), failed })); return { failed, safe: failed >= early } },
    steady() { const b = read(BOOT, {}); storage.setItem(BOOT, JSON.stringify({ ...b, steady: true, failed: 0 })); const l = copies().at(-1); if (!l || now() - l.at > 72e6) keep('automatic') },
    end() { const b = read(BOOT, {}); storage.setItem(BOOT, JSON.stringify({ ...b, open: false })) },
  }
}
