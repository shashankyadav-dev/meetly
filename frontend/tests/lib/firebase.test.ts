import { FirebaseError } from 'firebase/app'
import { beforeEach, expect, it, vi } from 'vitest'
import { getAuthToken } from '../../src/lib/firebase'

const session = vi.hoisted(() => ({
  authStateReady: vi.fn(),
  signOut: vi.fn(),
  currentUser: null as { getIdToken: () => Promise<string> } | null,
}))
vi.mock('firebase/auth', () => ({
  getAuth: () => session,
  connectAuthEmulator: vi.fn(),
}))

const failWith = (error: Error) => {
  session.currentUser = { getIdToken: () => Promise.reject(error) }
}

beforeEach(() => {
  vi.clearAllMocks()
  session.currentUser = null
})

it('has no token when signed out', async () => {
  expect(await getAuthToken(false)).toBeNull()
})

it('signs out when Firebase no longer accepts the session', async () => {
  failWith(new FirebaseError('auth/invalid-refresh-token', ''))
  expect(await getAuthToken(true)).toBeNull()
  expect(session.signOut).toHaveBeenCalledOnce()
})

it('keeps the session when the token cannot be renewed offline', async () => {
  failWith(new FirebaseError('auth/network-request-failed', ''))
  await expect(getAuthToken(true)).rejects.toThrow()
  expect(session.signOut).not.toHaveBeenCalled()
})
