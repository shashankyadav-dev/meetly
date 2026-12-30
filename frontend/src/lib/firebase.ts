import { FirebaseError, initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { getEnv } from '../config/env'

const { firebase, authEmulatorUrl } = getEnv()

export const auth = getAuth(initializeApp(firebase))

if (authEmulatorUrl) {
  // The built-in warning is a banner that covers the bottom of the app.
  connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true })
}

// Firebase refuses to renew the session. Other failures, such as being
// offline, are temporary and must not sign anyone out.
const SESSION_ENDED_CODES = [
  'auth/invalid-refresh-token',
  'auth/user-disabled',
  'auth/user-not-found',
  'auth/user-token-expired',
]

/**
 * Returns the signed-in user's ID token, or null when signed out. Signs the
 * user out when Firebase no longer accepts the session.
 */
export async function getAuthToken(
  forceRefresh: boolean,
): Promise<string | null> {
  // Wait for the persisted session, otherwise early requests look signed out.
  await auth.authStateReady()
  const user = auth.currentUser
  if (!user) return null

  try {
    return await user.getIdToken(forceRefresh)
  } catch (error) {
    const hasEnded =
      error instanceof FirebaseError && SESSION_ENDED_CODES.includes(error.code)
    if (!hasEnded) throw error
    // The user may have signed in to another account in the meantime.
    if (auth.currentUser === user) await auth.signOut()
    return null
  }
}
