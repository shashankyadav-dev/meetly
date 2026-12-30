import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createApp } from '../../src/app.ts'
import { HttpError } from '../../src/lib/HttpError.ts'
import type { RatePhoto } from '../../src/lib/vision.ts'
import { ProfileRequirementModel } from '../../src/models/ProfileRequirement.ts'
import { UserProfileModel } from '../../src/models/UserProfile.ts'
import { getProfileStatus } from '../../src/services/profile.ts'
import { createMemoryStorage } from '../helpers/memoryStorage.ts'
import { portrait } from '../helpers/photoAnalysis.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

useTestDatabase()

const storage = createMemoryStorage()
/** Stands in for Cloud Vision. */
const ratePhoto = vi.fn<RatePhoto>()
let server: Server
let photo: Buffer

beforeAll(async () => {
  photo = await createImage().jpeg().toBuffer()
  server = createApp({
    frontendOrigin: 'http://localhost:5173',
    // Stands in for Firebase: the token is the user ID.
    verifyToken: async (token) => ({ uid: token, email: null }),
    generateReply: vi.fn(),
    photoStorage: storage,
    ratePhoto,
  }).listen(0)
  await once(server, 'listening')
})

afterAll(() => {
  server.close()
})

beforeEach(() => {
  storage.files.clear()
  vi.restoreAllMocks()
  ratePhoto.mockReset().mockResolvedValue(portrait)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const createImage = (width = 40, height = 20) =>
  sharp({ create: { width, height, channels: 3, background: '#b77b80' } })

function send(
  method: string,
  path: string,
  { user = 'asha', body, type = 'image/jpeg' }: {
    user?: string | null
    body?: Buffer
    type?: string
  } = {},
) {
  const { port } = server.address() as AddressInfo
  return fetch(`http://127.0.0.1:${port}/api${path}`, {
    method,
    headers: {
      ...(body && { 'Content-Type': type }),
      ...(user && { Authorization: `Bearer ${user}` }),
    },
    body: body && new Uint8Array(body),
  })
}

async function upload(body = photo, user = 'asha'): Promise<string> {
  const response = await send('POST', '/profile/photos', { user, body })
  expect(response.status).toBe(201)
  const { photoId } = (await response.json()) as { photoId: string }
  return photoId
}

async function getPhotos(userId = 'asha') {
  const { completed } = await getProfileStatus(userId)
  return completed.find(({ field }) => field === 'photos')?.value
}

it('stores a photo, adds it to the profile and returns the status', async () => {
  const response = await send('POST', '/profile/photos', { body: photo })
  expect(response.status).toBe(201)
  const { photoId, status } = (await response.json()) as {
    photoId: string
    status: object
  }
  expect(status).toEqual(await getProfileStatus('asha'))
  expect([...storage.files.keys()]).toEqual([photoId])

  const second = await upload()
  expect(await getPhotos()).toEqual([photoId, second])
})

it.each(['jpeg', 'png', 'webp'] as const)('accepts %s', async (format) => {
  const body = await createImage().toFormat(format).toBuffer()
  const response = await send('POST', '/profile/photos', {
    body,
    type: `image/${format}`,
  })
  expect(response.status).toBe(201)
})

it('turns photos upright, shrinks them and drops where they were taken', async () => {
  const body = await createImage(3000, 1500)
    .withExif({
      IFD0: { Orientation: '6', Make: 'SecretPhone' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '18/1 31/1 0/1' },
    })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer()
  expect((await sharp(body).metadata()).exif).toBeDefined()

  const stored = storage.files.get(await upload(body))
  const metadata = await sharp(stored).metadata()
  expect(metadata).toMatchObject({ format: 'webp', width: 1024, height: 2048 })
  expect(metadata.exif).toBeUndefined()
  expect(metadata.orientation).toBeUndefined()
})

it.each([
  ['text named as a photo', Buffer.from('<script>'), 'image/png', 400],
  ['a broken photo', Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg', 400],
  [
    'an SVG named as a photo',
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
    'image/png',
    400,
  ],
  ['a PDF', Buffer.from('%PDF-1.4'), 'application/pdf', 415],
  ['a PDF named as a photo', Buffer.from('%PDF-1.4'), 'image/jpeg', 400],
  ['another type', Buffer.from('a'), 'image/svg+xml', 415],
  ['JSON', Buffer.from('{}'), 'application/json', 415],
  ['a file over 10 MB', Buffer.alloc(10 * 1024 * 1024 + 1), 'image/png', 413],
])('refuses %s', async (_case, body, type, status) => {
  const response = await send('POST', '/profile/photos', { body, type })
  expect(response.status).toBe(status)
  expect(ratePhoto).not.toHaveBeenCalled()
  expect(storage.files.size).toBe(0)
  expect(await UserProfileModel.countDocuments()).toBe(0)
})

it.each(['gif', 'tiff', 'avif'] as const)(
  'refuses %s named as a photo',
  async (format) => {
    const body = await createImage().toFormat(format).toBuffer()
    const response = await send('POST', '/profile/photos', { body })
    expect(response.status).toBe(400)
    expect(ratePhoto).not.toHaveBeenCalled()
  },
)

it('rates exactly the file it stores', async () => {
  const photoId = await upload()
  expect(ratePhoto).toHaveBeenCalledOnce()
  expect(ratePhoto.mock.calls[0]?.[0]).toEqual(storage.files.get(photoId))
})

it('refuses a forbidden photo with the reasons, keeping earlier ones', async () => {
  const allowed = await upload()
  const save = vi.spyOn(storage, 'save')
  ratePhoto.mockResolvedValue({
    ...portrait,
    ratings: {
      adult: 'VERY_LIKELY',
      racy: 'VERY_LIKELY',
      violence: 'UNLIKELY',
    },
  })
  const response = await send('POST', '/profile/photos', { body: photo })
  expect(response.status).toBe(422)
  expect(await response.json()).toEqual({
    error: {
      code: 'photo_rejected',
      message: expect.any(String),
      reasons: ['adult', 'racy'],
    },
  })
  expect(save).not.toHaveBeenCalled()
  expect(await getPhotos()).toEqual([allowed])
})

it('neither accepts nor stores a photo it cannot decide on', async () => {
  const save = vi.spyOn(storage, 'save')
  ratePhoto.mockResolvedValue({
    ...portrait,
    faces: [{ confidence: 0.9, area: 0.001 }],
  })
  const response = await send('POST', '/profile/photos', { body: photo })
  expect(response.status).toBe(422)
  expect(await response.json()).toEqual({
    error: {
      code: 'photo_review_required',
      message: expect.any(String),
      reasons: ['unclear_face'],
    },
  })
  expect(save).not.toHaveBeenCalled()
  expect(await UserProfileModel.countDocuments()).toBe(0)
})

it('counts a refused photo as missing', async () => {
  ratePhoto.mockResolvedValue({ ...portrait, faces: [] })
  await send('POST', '/profile/photos', { body: photo })
  const { missingRequiredFields } = await getProfileStatus('asha')
  expect(missingRequiredFields).toContain('photos')
})

it.each([
  [new HttpError(503, 'photo_moderation_unavailable', 'Try later.'), 503],
  [new Error('unexpected'), 500],
])('never stores a photo that could not be rated: %s', async (error, status) => {
  const save = vi.spyOn(storage, 'save')
  ratePhoto.mockRejectedValue(error)
  const response = await send('POST', '/profile/photos', { body: photo })
  expect(response.status).toBe(status)
  expect(save).not.toHaveBeenCalled()
  expect(await UserProfileModel.countDocuments()).toBe(0)
})

it('refuses more photos than the requirement allows, leaving no file', async () => {
  await ProfileRequirementModel.updateOne(
    { field: 'photos' },
    { 'validation.maxItems': 1 },
  )
  await upload()
  const response = await send('POST', '/profile/photos', { body: photo })
  expect(response.status).toBe(409)
  expect(storage.files.size).toBe(1)
  expect(await getPhotos()).toHaveLength(1)
})

it('changes nothing when the storage fails, without details', async () => {
  vi.spyOn(storage, 'save').mockRejectedValue(
    new HttpError(503, 'photo_storage_unavailable', 'Try later.'),
  )
  const response = await send('POST', '/profile/photos', { body: photo })
  expect(response.status).toBe(503)
  expect(await UserProfileModel.countDocuments()).toBe(0)
})

it('shows a photo to every signed-in user, and to nobody else', async () => {
  const photoId = await upload()
  const response = await send('GET', `/photos/${photoId}`, { user: 'rohan' })
  expect(response.status).toBe(200)
  expect(response.headers.get('Content-Type')).toBe('image/webp')
  expect(response.headers.get('Cache-Control')).toContain('private')
  expect(Buffer.from(await response.arrayBuffer())).toEqual(
    storage.files.get(photoId),
  )
  const signedOut = await send('GET', `/photos/${photoId}`, { user: null })
  expect(signedOut.status).toBe(401)
})

it('requires sign-in to upload and delete', async () => {
  const photoId = await upload()
  const requests = [
    send('POST', '/profile/photos', { user: null, body: photo }),
    send('DELETE', `/profile/photos/${photoId}`, { user: null }),
  ]
  for (const { status } of await Promise.all(requests)) expect(status).toBe(401)
  expect(storage.files.size).toBe(1)
})

it('deletes a photo of the user from the profile and the storage', async () => {
  const [first, second] = [await upload(), await upload()]
  const response = await send('DELETE', `/profile/photos/${first}`)
  expect(response.status).toBe(200)
  expect(await getPhotos()).toEqual([second])
  expect([...storage.files.keys()]).toEqual([second])
  expect((await send('GET', `/photos/${first}`)).status).toBe(404)
})

it('does not delete the photo of another user', async () => {
  const photoId = await upload()
  const response = await send('DELETE', `/profile/photos/${photoId}`, {
    user: 'rohan',
  })
  expect(response.status).toBe(404)
  expect(storage.files.size).toBe(1)
  expect(await getPhotos()).toEqual([photoId])
})

it('keeps a photo in the profile when its file cannot be deleted', async () => {
  const photoId = await upload()
  vi.spyOn(storage, 'remove').mockRejectedValue(
    new HttpError(503, 'photo_storage_unavailable', 'Try later.'),
  )
  const response = await send('DELETE', `/profile/photos/${photoId}`)
  expect(response.status).toBe(503)
  expect(await getPhotos()).toEqual([photoId])
})

it('refuses paths instead of photo IDs', async () => {
  const response = await send('GET', '/photos/..%2Fsecret')
  expect(response.status).toBe(400)
})
