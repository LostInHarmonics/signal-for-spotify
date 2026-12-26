/** Every failure the engine reports has a stable code, says whether trying again can help, and keeps its cause. */
export class SigError extends Error {
  constructor(code, message, { retryable = false, cause, detail } = {}) {
    super(message)
    this.name = 'SigError'
    this.code = code
    this.retryable = retryable
    this.detail = detail
    if (cause) this.cause = cause
  }
  toJSON() {
    return { code: this.code, message: this.message, retryable: this.retryable, detail: this.detail, cause: this.cause ? String(this.cause.message ?? this.cause) : undefined }
  }
}

export const toSigError = (e, code = 'internal') =>
  e instanceof SigError ? e : new SigError(e?.name === 'AbortError' ? 'cancelled' : code, String(e?.message ?? e), { cause: e })

export const throwIfAborted = signal => {
  if (signal?.aborted) throw new SigError('cancelled', 'Stopped')
}
