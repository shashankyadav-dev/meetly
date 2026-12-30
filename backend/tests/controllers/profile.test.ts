import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../../src/app.ts'
import { HttpError } from '../../src/lib/HttpError.ts'
import { UserProfileModel } from '../../src/models/UserProfile.ts'
import {
  removeProfilePhoto,
  suggestBio,
  updateProfile,
} from '../../src/services/profile.ts'
import { createMemoryStorage } from '../helpers/memoryStorage.ts'
import { requiredAnswers, saveRequiredAnswers } from '../helpers/profileAnswers.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

useTestDatabase()

const storage = createMemoryStorage()
let server: Server

beforeAll(async () => {
  server = createApp({
    frontendOrigin: 'http://localhost:5173',
    // Stands in for Firebase: the token is the user ID.
    verifyToken: async (token) => ({ uid: token, email: null }),
    generateReply: vi.fn(),
    photoStorage: storage,
    ratePhoto: vi.fn(),
  }).listen(0)
  await once(server, 'listening')
})

afterAll(() => {
  server.close()
})

async function send(
  method: string,
  path: string,
  { user, body }: { user?: string; body?: unknown } = {},
) {
  const { port } = server.address() as AddressInfo
  const response = await fetch(`http://127.0.0.1:${port}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(user && { Authorization: `Bearer ${user}` }),
    },
    body: JSON.stringify(body),
  })
  // Untyped on purpose: the tests check what is really sent.
  const responseBody = (await response.json()) as Record<string, unknown>
  return { status: response.status, body: responseBody }
}

it.each([
  ['GET', '/profile', undefined],
  ['PATCH', '/profile', { firstName: 'Asha' }],
  ['PUT', '/profile/bio', { text: 'Hi' }],
  ['POST', '/profile/bio/approval', { text: 'Hi' }],
  ['POST', '/profile/completion', undefined],
])('refuses %s %s without sign-in', async (method, path, body) => {
  expect(await send(method, path, { body })).toMatchObject({
    status: 401,
    body: { error: { code: 'unauthenticated' } },
  })
  expect(await UserProfileModel.countDocuments()).toBe(0)
})

it('saves valid fields, reports invalid ones and returns the status', async () => {
  const response = await send('PATCH', '/profile', {
    user: 'asha',
    body: { firstName: 'Asha', gender: 'unknown' },
  })
  expect(response).toMatchObject({
    status: 200,
    body: {
      saved: ['firstName'],
      rejected: [{ field: 'gender' }],
      status: { isComplete: false },
    },
  })
  const { body } = await send('GET', '/profile', { user: 'asha' })
  expect(body).toEqual(response.body.status)
})

it('never reaches the profile of another user', async () => {
  await send('PATCH', '/profile', { user: 'asha', body: { firstName: 'Asha' } })
  const response = await send('PATCH', '/profile', {
    user: 'rohan',
    body: { firebaseUid: 'asha', userId: 'asha', firstName: 'Rohan' },
  })
  expect(response.body.rejected).toHaveLength(2)

  const asha = await send('GET', '/profile', { user: 'asha' })
  expect(asha.body.completed).toMatchObject([{ value: 'Asha' }])
})

it('saves a bio the user wrote', async () => {
  const response = await send('PUT', '/profile/bio', {
    user: 'asha',
    body: { text: 'My own words' },
  })
  expect(response).toMatchObject({
    status: 200,
    body: { bio: { status: 'approved', text: 'My own words' } },
  })
})

it.each([
  ['PATCH', '/profile', {}],
  ['PATCH', '/profile', ['firstName']],
  ['PUT', '/profile/bio', {}],
  ['POST', '/profile/bio/approval', {}],
])('refuses %s %s with the body %j', async (method, path, body) => {
  expect(await send(method, path, { user: 'asha', body })).toMatchObject({
    status: 400,
    body: { error: { code: 'invalid_request' } },
  })
})

const approve = (text: string) =>
  send('POST', '/profile/bio/approval', { user: 'asha', body: { text } })
const complete = () => send('POST', '/profile/completion', { user: 'asha' })

/** Everything required, with the photo file in the storage. */
async function fillProfile() {
  storage.files.clear()
  storage.files.set('photo-1', Buffer.from('photo'))
  await saveRequiredAnswers('asha')
  await suggestBio('asha', 'I hike.')
}

it('approves exactly the bio the user has seen', async () => {
  await suggestBio('asha', 'Older')
  await suggestBio('asha', 'Newer')
  expect(await approve('Older')).toMatchObject({
    status: 409,
    body: { error: { code: 'bio_changed' } },
  })
  expect(await approve('Newer')).toMatchObject({
    status: 200,
    body: { bio: { status: 'approved', text: 'Newer', suggestion: null } },
  })
  expect((await approve('Newer')).status).toBe(409)
})

it('completes a profile only after the bio is approved', async () => {
  await fillProfile()
  expect((await complete()).body).toMatchObject({
    isComplete: false,
    completedAt: null,
    missingRequiredFields: ['bio'],
  })

  // Meeting every requirement is not enough: the photo files get checked too.
  expect((await approve('I hike.')).body).toMatchObject({
    isComplete: true,
    completedAt: null,
  })
  const { status, body } = await complete()
  expect(status).toBe(200)
  expect(body.completedAt).toEqual(expect.any(String))
  expect((await complete()).body.completedAt).toBe(body.completedAt)
})

it.each(Object.keys(requiredAnswers))(
  'does not complete a profile without %s',
  async (field) => {
    await fillProfile()
    await approve('I hike.')
    await UserProfileModel.updateOne({}, { $unset: { [`answers.${field}`]: 1 } })
    expect((await complete()).body).toMatchObject({
      isComplete: false,
      completedAt: null,
      missingRequiredFields: [field],
    })
  },
)

it('accepts an edited bio without another approval', async () => {
  await fillProfile()
  const body = { text: 'I hike and read.' }
  await send('PUT', '/profile/bio', { user: 'asha', body })
  expect((await complete()).body).toMatchObject({
    completedAt: expect.any(String),
    bio: { status: 'approved', text: 'I hike and read.', suggestion: null },
  })
})

it('takes lost photos out of the profile instead of completing it', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await fillProfile()
  await approve('I hike.')
  storage.files.clear()
  expect((await complete()).body).toMatchObject({
    isComplete: false,
    completedAt: null,
    missingRequiredFields: ['photos'],
  })
})

it('does not complete a profile while photos cannot be checked', async () => {
  await fillProfile()
  await approve('I hike.')
  const exists = vi
    .spyOn(storage, 'exists')
    .mockRejectedValue(new HttpError(503, 'photo_storage_unavailable', 'Later'))
  expect((await complete()).status).toBe(503)
  exists.mockRestore()

  const { body } = await send('GET', '/profile', { user: 'asha' })
  expect(body).toMatchObject({ isComplete: true, completedAt: null })
  expect((await complete()).body.completedAt).toEqual(expect.any(String))
})

it('does not complete a profile that changes during the check', async () => {
  await fillProfile()
  await approve('I hike.')
  const exists = vi.spyOn(storage, 'exists').mockImplementation(async () => {
    await updateProfile('asha', { firstName: null })
    return true
  })
  expect((await complete()).body).toMatchObject({
    isComplete: false,
    completedAt: null,
  })
  exists.mockRestore()
})

it('is no longer completed once a required detail is gone', async () => {
  await fillProfile()
  await approve('I hike.')
  await complete()
  await removeProfilePhoto('asha', 'photo-1')
  const { body } = await send('GET', '/profile', { user: 'asha' })
  expect(body).toMatchObject({ isComplete: false, completedAt: null })
})
