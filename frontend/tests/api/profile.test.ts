import { beforeEach, expect, it, vi } from 'vitest'
import {
  approveBio,
  completeProfile,
  fetchProfileStatus,
  saveBio,
  saveProfileAnswer,
} from '../../src/api/profile'
import { getAuthToken } from '../../src/lib/firebase'

vi.mock('../../src/lib/firebase', () => ({ getAuthToken: vi.fn() }))

const fetchMock = vi.fn<typeof fetch>()
const { signal } = new AbortController()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(getAuthToken).mockResolvedValue('id-token')
})

it('saves one answer as the signed-in user', async () => {
  fetchMock.mockResolvedValue(Response.json({ saved: ['a'], rejected: [] }))
  expect(await saveProfileAnswer('a', '1', signal)).toEqual({ isSaved: true })

  const [url, options] = fetchMock.mock.calls[0] ?? []
  expect(url).toBe('http://api.test/profile')
  expect(options?.method).toBe('PATCH')
  expect(options?.body).toBe('{"a":"1"}')
  expect(new Headers(options?.headers).get('Authorization')).toBe(
    'Bearer id-token',
  )
})

it('reports a refused answer', async () => {
  fetchMock.mockResolvedValue(
    Response.json({ saved: [], rejected: [{ field: 'a', problem: 'No' }] }),
  )
  expect(await saveProfileAnswer('a', '1', signal)).toEqual({ isSaved: false })
})

it('refuses an unexpected response', async () => {
  fetchMock.mockResolvedValue(Response.json({}))
  await expect(saveProfileAnswer('a', '1', signal)).rejects.toThrow('Unexpected')
})

it.each([
  ['GET', '/profile', undefined, () => fetchProfileStatus(signal)],
  ['POST', '/profile/completion', undefined, () => completeProfile(signal)],
  ['POST', '/profile/bio/approval', '{"text":"Hi"}', () => approveBio('Hi', signal)],
  ['PUT', '/profile/bio', '{"text":"Hi"}', () => saveBio('Hi', signal)],
])('calls %s %s and returns the status', async (method, path, body, call) => {
  const completedAt = '2026-01-01T00:00:00.000Z'
  fetchMock.mockResolvedValue(Response.json({ isComplete: true, completedAt }))
  expect(await call()).toEqual({ isComplete: true, isCompleted: true })
  const [url, options] = fetchMock.mock.calls[0] ?? []
  expect(url).toBe(`http://api.test${path}`)
  expect(options).toMatchObject({ method, body })
})
