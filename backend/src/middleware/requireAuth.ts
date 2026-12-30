import type { RequestHandler } from 'express'
import type { AuthenticatedUser, VerifyToken } from '../lib/firebase.ts'
import { HttpError } from '../lib/HttpError.ts'

declare global {
  namespace Express {
    interface Locals {
      /** Set on every route behind requireAuth. */
      user: AuthenticatedUser
    }
  }
}

const isFirebaseAuthError = (
  error: unknown,
): error is Error & { code: string } =>
  error instanceof Error &&
  'code' in error &&
  typeof error.code === 'string' &&
  error.code.startsWith('auth/')

/** Rejects requests without a valid Firebase ID token. */
export function requireAuth(verifyToken: VerifyToken): RequestHandler {
  return async (request, response, next) => {
    const token = /^Bearer (\S+)$/i.exec(request.get('Authorization') ?? '')?.[1]
    if (!token) {
      throw new HttpError(401, 'unauthenticated', 'Sign in to continue.')
    }

    try {
      response.locals.user = await verifyToken(token)
    } catch (error) {
      if (!isFirebaseAuthError(error)) throw error
      // Firebase uses the same code for a bad token and for failing to fetch
      // Google's public keys, so the reason has to reach the logs.
      if (error.code !== 'auth/id-token-expired') {
        console.warn(`Rejected ID token: ${error.message}`)
      }
      throw new HttpError(
        401,
        'invalid_token',
        'Your session is invalid or has expired. Sign in again.',
      )
    }
    next()
  }
}
