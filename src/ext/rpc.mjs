/**
 * Talks to the worker. Starts it on the first request and closes it soon after nobody needs it, so an idle app holds no history in memory.
 * idleMs: how long to wait before closing it, in milliseconds, or a function that says so.
 * If the worker dies, everything waiting is told so and the next request starts a new one.
 */
export function createRpc({ spawn, idleMs = 45000, onEvent = () => {}, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let worker = null, next = 1, idle = null, jobsRunning = false, held = false
  const waiting = new Map(), info = { starts: 0, calls: 0, failures: 0, error: null, slowest: { method: null, ms: 0 } }
  const rest = () => { clearTimer(idle); if (worker && !held && !waiting.size && !jobsRunning) idle = setTimer(() => { if (!held && !waiting.size && !jobsRunning) close() }, typeof idleMs === 'function' ? idleMs() : idleMs) }
  function close() { worker?.terminate(); worker = null }
  function die(message) { info.error = message; close(); for (const w of waiting.values()) w.no({ code: 'worker_stopped', message: 'The background worker stopped. Try again.', retryable: true }); waiting.clear(); jobsRunning = false }
  function start() {
    info.starts++
    worker = spawn()
    worker.onmessage = ({ data: m }) => {
      if (m.event) { if (m.event === 'job') jobsRunning = m.data.state === 'running'; onEvent(m.event, m.data); rest(); return }
      const w = waiting.get(m.id)
      if (!w) return
      if (m.progress) return w.progress?.(m.progress)
      waiting.delete(m.id); w.signal?.removeEventListener('abort', w.stop)
      if (m.ms > info.slowest.ms) info.slowest = { method: w.method, ms: Math.round(m.ms) }
      m.ok ? w.ok(m.value) : (info.failures++, w.no(m.error)); rest()
    }
    worker.onerror = e => { e.preventDefault?.(); die(e.message ?? 'unknown') }
  }
  return {
    info: () => ({ ...info, alive: !!worker, waiting: waiting.size, jobsRunning, held }), close,
    /** A visible page that uses the engine keeps it awake, so it always answers at once. */
    hold(on) { held = on; if (on) clearTimer(idle); else rest() },
    call(method, params, { signal, progress, transfer } = {}) {
      return new Promise((ok, no) => {
        if (signal?.aborted) return no({ code: 'cancelled', message: 'Stopped' })
        if (!worker) try { start() } catch (e) { info.error = String(e.message ?? e); return no({ code: 'worker_stopped', message: 'The background worker could not start', retryable: true }) }
        clearTimer(idle); info.calls++
        const id = next++, stop = () => worker?.postMessage({ stop: id })
        waiting.set(id, { ok, no, progress, signal, stop, method }); signal?.addEventListener('abort', stop, { once: true })
        worker.postMessage({ id, method, params }, transfer ?? [])
      })
    },
  }
}
