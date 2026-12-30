import { initializeApp, type App } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { HttpError } from './HttpError.ts'

export interface AuthenticatedUser {
  uid: string
  email: string | null
}

export type VerifyToken = (idToken: string) => Promise<AuthenticatedUser>

export interface FirebaseConfig {
  projectId: string
  storageBucket: string
}

/**
 * The SDK looks for credentials itself, when they are first needed: the file in
 * GOOGLE_APPLICATION_CREDENTIALS, or the account of the server on Google Cloud.
 */
export const createFirebaseApp = (config: FirebaseConfig): App =>
  initializeApp(config)

/** Checking ID tokens only needs the project ID, not a service account key. */
export function createTokenVerifier(app: App): VerifyToken {
  const auth = getAuth(app)
  return async (idToken) => {
    const { uid, email, firebase } = await auth.verifyIdToken(idToken)
    // The project's public API key also works outside our frontend, so other
    // sign-in methods have to be refused here too.
    if (firebase.sign_in_provider !== 'google.com') {
      throw new HttpError(
        403,
        'sign_in_method_not_allowed',
        'Sign in with Google to continue.',
      )
    }
    return { uid, email: email ?? null }
  }
}
