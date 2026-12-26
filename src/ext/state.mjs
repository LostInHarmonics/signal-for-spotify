/** One place for what the pages remember. Values are saved as they change; subscribers hear only about the keys they asked for. */
export function createState({ storage, prefix = 'sig2:', defaults = {}, now = Date.now } = {}) {
  const values = new Map(), subs = new Map()
  const read = k => { try { const v = storage.getItem(prefix + k); return v === null ? undefined : JSON.parse(v) } catch { return undefined } }
  return {
    // A saved value of another kind than expected (a damaged or much older one) would break whatever reads it, so the default is used instead
    get(k) { if (!values.has(k)) { const v = read(k), d = defaults[k], fits = v !== undefined && v !== null && (d === undefined || typeof v === typeof d && Array.isArray(v) === Array.isArray(d)); values.set(k, fits ? v : structuredClone(d)) } return values.get(k) },
    set(k, v, { save = true } = {}) {
      if (JSON.stringify(v) === JSON.stringify(this.get(k))) return
      values.set(k, v)
      if (save) try { v === undefined ? storage.removeItem(prefix + k) : storage.setItem(prefix + k, JSON.stringify(v)) } catch { /* storage full: the value still works until the app closes */ }
      for (const f of [...subs.get(k) ?? []]) f(v)
    },
    on(k, f) { if (!subs.has(k)) subs.set(k, new Set()); subs.get(k).add(f); return () => subs.get(k).delete(f) },
    snapshot: () => Object.fromEntries(values), count: () => [...subs.values()].reduce((s, x) => s + x.size, 0), now,
  }
}
