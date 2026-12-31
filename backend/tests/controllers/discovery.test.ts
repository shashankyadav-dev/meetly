import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../../src/app.ts'
import { DemoProfileModel } from '../../src/models/DemoProfile.ts'
import { UserProfileModel } from '../../src/models/UserProfile.ts'
import {
  markProfileCompleted,
  saveBio,
  updateProfile,
} from '../../src/services/profile.ts'
import { createMemoryStorage } from '../helpers/memoryStorage.ts'
import { saveRequiredAnswers } from '../helpers/profileAnswers.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

useTestDatabase()

let server: Server

beforeAll(async () => {
  server = createApp({
    frontendOrigin: 'http://localhost:5173',
    // Stands in for Firebase: the token is the user ID.
    verifyToken: async (token) => ({ uid: token, email: null }),
    generateReply: vi.fn(),
    photoStorage: createMemoryStorage(),
    ratePhoto: vi.fn(),
  }).listen(0)
  await once(server, 'listening')
})

afterAll(() => {
  server.close()
})

afterEach(() => {
  vi.restoreAllMocks()
})

async function getProfiles(user?: string) {
  const { port } = server.address() as AddressInfo
  const response = await fetch(`http://127.0.0.1:${port}/api/profiles`, {
    headers: user ? { Authorization: `Bearer ${user}` } : {},
  })
  // Untyped on purpose: the tests check what is really sent.
  const body = (await response.json()) as { profiles: { id: string }[] }
  return { status: response.status, body }
}

async function createCompletedUser(userId: string): Promise<string> {
  await saveRequiredAnswers(userId)
  await updateProfile(userId, { interests: ['live_music', 'Chess'] })
  await saveBio(userId, 'Hello there.')
  await markProfileCompleted(userId, async () => true)
  const profile = await UserProfileModel.findOne({ firebaseUid: userId })
  return String(profile?._id)
}

const createDemo = (demoId: string, changes: object = {}) =>
  // Past Mongoose, as the Python script does.
  DemoProfileModel.collection.insertOne({
    demoId,
    firstName: 'Ananya',
    dateOfBirth: '1999-03-14',
    location: { name: 'Mumbai', region: 'Maharashtra, India' },
    interests: ['film', 'Street photography'],
    bio: 'Film editor.',
    createdAt: new Date(),
    ...changes,
  })

it('needs a sign-in', async () => {
  expect((await getProfiles()).status).toBe(401)
})

it('is empty without other users and demo profiles', async () => {
  await createCompletedUser('asha')
  expect(await getProfiles('asha')).toEqual({
    status: 200,
    body: { profiles: [] },
  })
})

it('lists other users, then marked demo profiles, with public details only', async () => {
  const id = await createCompletedUser('ravi')
  await createDemo('demo-02')
  await createDemo('demo-01')

  const { body } = await getProfiles('asha')

  const age = expect.any(Number)
  const demo = {
    isDemo: true,
    firstName: 'Ananya',
    age,
    location: { name: 'Mumbai', region: 'Maharashtra, India' },
    interests: ['Film', 'Street photography'],
    bio: 'Film editor.',
  }
  // Exact, so that nothing private can slip in, such as coordinates.
  expect(body.profiles).toEqual([
    {
      id,
      isDemo: false,
      firstName: 'Asha',
      age,
      location: { name: 'Mumbai', region: 'Maharashtra, India' },
      interests: ['Live music', 'Chess'],
      bio: 'Hello there.',
      photo: { type: 'stored', id: 'photo-1' },
    },
    { id: 'demo-01', ...demo, photo: { type: 'demo', id: 'demo-01' } },
    { id: 'demo-02', ...demo, photo: { type: 'demo', id: 'demo-02' } },
  ])
})

it('leaves out users who have not completed their profile', async () => {
  await saveRequiredAnswers('ravi')
  expect((await getProfiles('asha')).body.profiles).toEqual([])
})

it('leaves out users whose profile is no longer complete', async () => {
  await createCompletedUser('ravi')
  await updateProfile('ravi', { gender: null })
  expect((await getProfiles('asha')).body.profiles).toEqual([])
})

it('skips a broken demo profile and reports it', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  await createDemo('demo-01', { dateOfBirth: 'unknown' })
  await createDemo('demo-02')

  const { body } = await getProfiles('asha')

  expect(body.profiles.map(({ id }) => id)).toEqual(['demo-02'])
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('demo-01'))
})
