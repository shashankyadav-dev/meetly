import { beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '../../src/api/client'
import {
  deleteProfilePhoto,
  fetchPhoto,
  getRejectionReasons,
  uploadProfilePhoto,
} from '../../src/api/photos'
import { getAuthToken } from '../../src/lib/firebase'

vi.mock('../../src/lib/firebase', () => ({ getAuthToken: vi.fn() }))

const fetchMock = vi.fn<typeof fetch>()
const { signal } = new AbortController()
const photo = new File(['x'], 'a.png', { type: 'image/png' })

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(getAuthToken).mockResolvedValue('id-token')
})

it('sends the file itself with its type, as the signed-in user', async () => {
  fetchMock.mockResolvedValue(Response.json({ photoId: 'id-a', status: {} }))
  expect(await uploadProfilePhoto(photo, signal)).toBe('id-a')

  const [url, options] = fetchMock.mock.calls[0] ?? []
  const headers = new Headers(options?.headers)
  expect(url).toBe('http://api.test/profile/photos')
  expect(options?.method).toBe('POST')
  expect(options?.body).toBe(photo)
  expect(headers.get('Content-Type')).toBe('image/png')
  expect(headers.get('Authorization')).toBe('Bearer id-token')
})

it('refuses an unexpected upload response', async () => {
  fetchMock.mockResolvedValue(Response.json({}))
  await expect(uploadProfilePhoto(photo, signal)).rejects.toThrow('Unexpected')
})

it('reads why a photo was rejected', async () => {
  const body = { error: { code: 'photo_rejected', reasons: ['adult', 'racy'] } }
  fetchMock.mockResolvedValue(Response.json(body, { status: 422 }))
  const error = await uploadProfilePhoto(photo, signal).catch(
    (reason: unknown) => reason,
  )
  expect(getRejectionReasons(error)).toEqual(['adult', 'racy'])
})

it('tells a rejection without readable reasons from other failures', () => {
  expect(getRejectionReasons(new ApiError(422, null))).toEqual([])
  expect(
    getRejectionReasons(new ApiError(422, { error: { reasons: [1] } })),
  ).toEqual([])
  expect(getRejectionReasons(new ApiError(503, null))).toBeNull()
  expect(getRejectionReasons(new Error('offline'))).toBeNull()
})

it('deletes a photo by its ID', async () => {
  fetchMock.mockResolvedValue(Response.json({}))
  await deleteProfilePhoto('id-a', signal)
  const [url, options] = fetchMock.mock.calls[0] ?? []
  expect(url).toBe('http://api.test/profile/photos/id-a')
  expect(options?.method).toBe('DELETE')
})

it('loads a photo as a file, as the signed-in user', async () => {
  const file = new Blob(['x'], { type: 'image/webp' })
  const response = new Response(null, {
    headers: { 'Content-Type': 'image/webp' },
  })
  vi.spyOn(response, 'blob').mockResolvedValue(file)
  fetchMock.mockResolvedValue(response)

  expect(await fetchPhoto('id-a', signal)).toBe(file)
  const [url, options] = fetchMock.mock.calls[0] ?? []
  expect(url).toBe('http://api.test/photos/id-a')
  expect(new Headers(options?.headers).get('Authorization')).toBe(
    'Bearer id-token',
  )
})

it('refuses a photo response that is no image', async () => {
  fetchMock.mockResolvedValue(Response.json({}))
  await expect(fetchPhoto('id-a', signal)).rejects.toThrow('Unexpected')
})
