/**
 * Remembers which stretch of a song was heard each time, so the parts you go back to can be found. Starts today: no service tells where in a song you listened before.
 * Kept in this browser until the music engine is awake anyway; nothing is sent anywhere.
 */
export function createPasses({ read, now = Date.now, load, save, most = 1200 }) {
  let cur = null, list = load() ?? []
  const here = () => { const s = read(); return s && /^spotify:track:\w{22}$/.test(s.uri ?? '') && s.duration > 0 && s.normal ? s : null }
  function close() { if (!cur) return; const { id, from, at, long, speed } = cur, to = Math.min(long, from + (now() - at) * speed); cur = null; if (to - from < 800) return; list.push([id, Math.round(from), Math.round(to), long]); if (list.length > most) list = list.slice(-most); save(list) }
  return {
    /** Call for every change Spotify announces. */
    follow() {
      const s = here(), id = s?.uri.split(':')[2]; if (cur) { const should = cur.from + (now() - cur.at) * cur.speed; if (s && !s.paused && id === cur.id && Math.abs(s.position - should) < 1500) return; close() }
      if (s && !s.paused) cur = { id, from: s.position, at: now(), long: s.duration, speed: s.speed || 1 }
    },
    close, pending: () => list.length, take() { const l = list; list = []; save(list); return l }, put(l) { list = [...l, ...list].slice(-most); save(list) },
  }
}
