import type { Request } from 'express'
import type { z } from 'zod'
import { describeProblems } from './describeProblems.ts'
import { HttpError } from './HttpError.ts'

/** Validates a request body, naming every invalid field in a 400 error. */
export function parseBody<T>(schema: z.ZodType<T>, request: Request): T {
  const result = schema.safeParse(request.body)
  if (result.success) return result.data
  throw new HttpError(
    400,
    'invalid_request',
    describeProblems(result.error, 'body'),
  )
}
