import type { ErrorRequestHandler, RequestHandler } from 'express'
import { HttpError } from '../lib/HttpError.ts'

export const notFound: RequestHandler = () => {
  throw new HttpError(404, 'not_found', 'This endpoint does not exist.')
}

/** Express reports unreadable requests, such as broken JSON, as 4xx errors. */
const isClientError = (error: unknown): error is Error & { status: number } =>
  error instanceof Error &&
  'status' in error &&
  typeof error.status === 'number' &&
  error.status >= 400 &&
  error.status < 500

function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error
  if (isClientError(error)) {
    return new HttpError(
      error.status,
      'bad_request',
      'The request could not be read.',
    )
  }
  console.error(error)
  return new HttpError(500, 'internal_error', 'Something went wrong.')
}

// Express recognises error handlers by their four parameters.
export const errorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error)
    return
  }
  const { status, code, message, reasons, retryAfterSeconds } =
    toHttpError(error)
  if (retryAfterSeconds !== undefined) {
    response.set('Retry-After', String(retryAfterSeconds))
  }
  // JSON leaves out what is undefined.
  response
    .status(status)
    .json({ error: { code, message, reasons, retryAfterSeconds } })
}
