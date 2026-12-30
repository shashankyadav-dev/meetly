import type { App } from 'firebase-admin/app'
import { expect, it, vi } from 'vitest'
import { createTokenVerifier } from '../../src/lib/firebase.ts'

const verifyIdToken = vi.hoisted(() => vi.fn())
vi.mock('firebase-admin/app', () => ({ initializeApp: vi.fn() }))
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ verifyIdToken }) }))

const verifyToken = createTokenVerifier({} as App)
const tokenFrom = (provider: string) => ({
  uid: 'user-1',
  email: 'a@b.test',
  firebase: { sign_in_provider: provider },
})

it('returns the user of a Google token', async () => {
  verifyIdToken.mockResolvedValue(tokenFrom('google.com'))
  expect(await verifyToken('token')).toEqual({
    uid: 'user-1',
    email: 'a@b.test',
  })
})

it.each(['password', 'anonymous'])('refuses a %s token', async (provider) => {
  verifyIdToken.mockResolvedValue(tokenFrom(provider))
  await expect(verifyToken('token')).rejects.toMatchObject({ status: 403 })
})
