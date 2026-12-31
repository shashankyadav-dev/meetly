/** An error whose message is safe to send to the client. */
export class HttpError extends Error {
  readonly status: number
  readonly code: string
  /** Machine-readable details, also sent to the client. */
  readonly reasons?: readonly string[]
  /** When a request can succeed again, for the Retry-After header too. */
  readonly retryAfterSeconds?: number

  constructor(
    status: number,
    code: string,
    message: string,
    reasons?: readonly string[],
    retryAfterSeconds?: number,
  ) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
    this.reasons = reasons
    this.retryAfterSeconds = retryAfterSeconds
  }
}
