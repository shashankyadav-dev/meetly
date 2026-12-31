import { beforeEach, expect, it, vi } from 'vitest'
import { fetchProfiles } from '../../src/api/profiles'
import { getAuthToken } from '../../src/lib/firebase'

vi.mock('../../src/lib/firebase', () => ({ getAuthToken: vi.fn() }))

const fetchMock = vi.fn<typeof fetch>()
const { signal } = new AbortController()

const profile = {
  id: 'demo-01',
  isDemo: true,
  firstName: 'Ananya',
  age: 27,
  location: { name: 'Mumbai', region: 'Maharashtra, India' },
  interests: ['Film'],
  bio: null,
  photo: { type: 'demo', id: 'demo-01' },
}

const load = (...profiles: object[]) => {
  fetchMock.mockResolvedValue(Response.json({ profiles }))
  return fetchProfiles(signal)
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(getAuthToken).mockResolvedValue('id-token')
})

it('converts demo profiles and profiles of users', async () => {
  const user = {
    ...profile,
    id: 'user-1',
    isDemo: false,
    location: { name: 'Singapore', region: '' },
    photo: { type: 'stored', id: 'photo-1' },
  }
  expect(await load(profile, user)).toEqual([
    {
      id: 'demo-01',
      isDemo: true,
      name: 'Ananya',
      age: 27,
      location: 'Mumbai, Maharashtra, India',
      interests: ['Film'],
      bio: null,
      photo: { type: 'demo', url: '/demo-profiles/demo-01.svg' },
    },
    expect.objectContaining({
      isDemo: false,
      location: 'Singapore',
      photo: { type: 'stored', photoId: 'photo-1' },
    }),
  ])
})

it.each([
  { age: '27' },
  { isDemo: undefined },
  { location: 'Mumbai' },
  { interests: [1] },
  { photo: { type: 'link', id: 'https://example.com' } },
])('refuses an unexpected profile: %j', async (changes) => {
  await expect(load({ ...profile, ...changes })).rejects.toThrow('Unexpected')
})
