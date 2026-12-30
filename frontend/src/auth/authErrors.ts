import { FirebaseError } from 'firebase/app'

/** Closing Google's window is a choice, not a problem to report. */
const CANCELLED_CODES = [
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/user-cancelled',
]

const messages: Record<string, string> = {
  'auth/popup-blocked':
    'Your browser blocked the Google window. Allow pop-ups for Meetly and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/too-many-requests':
    'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed':
    'Couldn’t connect. Check your connection and try again.',
}

/** Message for a failed sign-in, or undefined when the user cancelled it. */
export function getSignInProblem(error: unknown): string | undefined {
  const code = error instanceof FirebaseError ? error.code : ''
  if (CANCELLED_CODES.includes(code)) return undefined
  if (messages[code]) return messages[code]
  // Likely a setup problem, such as a wrong key, that only developers can fix.
  console.error('Sign-in failed', error)
  return 'Something went wrong. Please try again.'
}
