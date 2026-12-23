import { SigError, throwIfAborted } from './errors.mjs'

export const sleep = (ms, signal) => new Promise((ok, no) => {
  if (signal?.aborted) return no(new SigError('cancelled', 'Stopped'))
  const t = setTimeout(done, ms)
  function done() { signal?.removeEventListener('abort', stop); ok() }
  function stop() { clearTimeout(t); no(new SigError('cancelled', 'Stopped')) }
  signal?.addEventListener('abort', stop, { once: true })
})

/**
 * One request at a time, never closer together than `gap` ms. Failed requests wait 1, 2, 4... seconds (with jitter) or as long as the server asks.
 * Errors that cannot fix themselves (404, 403) are not repeated.
 */
export function createClient({ fetch, gap = 300, tries = 6, base = 1000, cap = 60000, timeout = 45000, random = Math.random, wait = sleep, now = Date.now, stats = {} }) {
  let last = -Infinity, queue = Promise.resolve()
  Object.assign(stats, { requests: 0, retries: 0, failures: 0, bytes: 0, waitedMs: 0, lastStatus: null, lastError: null })

  async function once(url, signal) {
    const pause = last + gap - now()
    if (pause > 0) { stats.waitedMs += pause; await wait(pause, signal) }
    last = now()
    stats.requests++
    const stop = new AbortController(), relay = () => stop.abort(), timer = setTimeout(relay, timeout)
    signal?.addEventListener('abort', relay, { once: true })
    try {
      const r = await fetch(url, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
      stats.lastStatus = r.status
      if (r.ok) { const text = await r.text(); stats.bytes += text.length; return JSON.parse(text) }
      const after = Number(r.headers?.get?.('retry-after'))
      throw new SigError(r.status === 429 ? 'rate_limited' : r.status === 404 ? 'not_found' : r.status === 403 || r.status === 401 ? 'forbidden' : 'http_' + r.status, `The server answered ${r.status}`,
        { retryable: r.status === 429 || r.status >= 500, detail: { status: r.status, retryAfterMs: after > 0 ? after * 1000 : null } })
    } catch (e) {
      throwIfAborted(signal)
      if (e instanceof SigError) throw e
      if (e instanceof SyntaxError) throw new SigError('bad_response', 'The server sent something that is not JSON', { retryable: true, cause: e })
      throw new SigError(stop.signal.aborted ? 'timeout' : 'network', stop.signal.aborted ? 'The server took too long' : 'Could not reach the server', { retryable: true, cause: e })
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', relay) }
  }

  async function run(url, { signal, onRetry }) {
    for (let n = 1; ; n++) {
      throwIfAborted(signal)
      try { return await once(url, signal) } catch (e) {
        stats.lastError = e.code
        if (!e.retryable || n >= tries) { if (e.code !== 'cancelled') stats.failures++; throw e }
        const delay = Math.min(cap, e.detail?.retryAfterMs ?? base * 2 ** (n - 1) * (0.75 + random() * 0.5))
        stats.retries++
        onRetry?.({ attempt: n, delay, code: e.code })
        await wait(delay, signal)
      }
    }
  }
  const get = (url, options = {}) => {
    const mine = queue.then(() => run(url, options))
    queue = mine.catch(() => {})
    return mine
  }
  return { get, stats }
}
