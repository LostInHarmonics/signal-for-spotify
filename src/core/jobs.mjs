import { SigError, toSigError } from './errors.mjs'

/**
 * Long work, done in steps. After every step the results and the position reached are saved in one write,
 * so closing Spotify at any moment loses at most the step in progress. States:
 * running, paused (by you), interrupted (the app closed), failed (with the reason), cancelled, done.
 */
export class JobRunner {
  constructor({ store, handlers, emit = () => {}, now = Date.now }) {
    Object.assign(this, { store, handlers, emit, now })
    this.live = new Map()
  }
  async list() { return (await this.store.entries('jobs')).map(x => x[1]).sort((a, b) => b.created - a.created) }

  /** Called once at start: anything still marked running was cut off. */
  async recover() {
    const cut = []
    for (const j of await this.list()) if (j.state === 'running' && !this.live.has(j.id)) { j.state = 'interrupted'; j.updated = this.now(); await this.save(j); cut.push(j) }
    return cut
  }
  async save(job, ops = []) { await this.store.batch([...ops, { store: 'jobs', key: job.id, value: job }]); this.emit({ ...job }) }

  async start(type, params = {}) {
    if (!this.handlers[type]) throw new SigError('unknown_job', `There is no job called ${type}`)
    for (const l of this.live.values()) if (l.job.type === type) throw new SigError('already_running', 'That is already running')
    for (const old of (await this.list()).filter(j => j.type === type && (j.state === 'done' || j.state === 'cancelled')).slice(2)) await this.store.batch([{ store: 'jobs', key: old.id, del: true }])
    const job = { id: `${type}-${this.now().toString(36)}`, type, params, state: 'running', cursor: null, done: 0, total: null, note: '', error: null, created: this.now(), updated: this.now(), result: null }
    return this.run(job)
  }
  async resume(id) {
    const job = await this.store.get('jobs', id)
    if (!job) throw new SigError('unknown_job', 'That job no longer exists')
    if (this.live.has(id)) return job
    if (job.state === 'done' || job.state === 'cancelled') throw new SigError('job_over', 'That job has already ended')
    return this.run({ ...job, state: 'running', error: null })
  }
  async pause(id) { return this.stop(id, 'paused') }
  async cancel(id) {
    if (this.live.has(id)) return this.stop(id, 'cancelled')
    const job = await this.store.get('jobs', id)
    if (job && job.state !== 'done') { job.state = 'cancelled'; job.updated = this.now(); await this.save(job) }
    return job
  }
  async stop(id, state) {
    const l = this.live.get(id)
    if (!l) return this.store.get('jobs', id)
    l.want = state
    l.abort.abort()
    return l.finished
  }
  /** Starts the loop and returns the saved record at once; `wait(id)` gives the final one. */
  async run(job) {
    const live = { job, abort: new AbortController(), want: null }
    this.live.set(job.id, live)
    await this.save(job)
    live.finished = this.loop(live).finally(() => this.live.delete(job.id))
    live.finished.catch(() => {})
    return { ...job }
  }
  wait(id) { return this.live.get(id)?.finished ?? this.store.get('jobs', id) }

  async loop(live) {
    const { job, abort } = live, handler = this.handlers[job.type]
    try {
      for (;;) {
        if (live.want) throw new SigError('cancelled', 'Stopped')
        const step = await handler.step(job, { signal: abort.signal, note: text => this.emit({ ...job, note: text }) })
        Object.assign(job, { cursor: step.cursor ?? job.cursor, done: step.done ?? job.done, total: step.total ?? job.total, note: step.note ?? '', result: step.result ?? job.result, updated: this.now() })
        if (step.finished) job.state = 'done'
        await this.save(job, step.ops)
        await step.committed?.()
        if (step.finished) return { ...job }
      }
    } catch (e) {
      const err = toSigError(e)
      job.state = live.want ?? 'failed'
      job.error = live.want ? null : err.toJSON()
      job.updated = this.now()
      try { await this.save(job) } catch { this.emit({ ...job }) }
      return { ...job }
    }
  }
}
