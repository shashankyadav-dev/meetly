import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { findPlaceAt, searchPlaces } from '../../src/api/places'

const fetchMock = vi.fn<typeof fetch>()
const { signal } = new AbortController()

const respondWith = (...features: unknown[]) =>
  fetchMock.mockResolvedValue(Response.json({ features }))

const feature = (properties: object, coordinates: unknown = [72.87, 19.05]) => ({
  properties: { osm_type: 'R', osm_id: 1, ...properties },
  geometry: { coordinates },
})

const city = { osm_key: 'place', osm_value: 'city' }

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('searches cities without sending credentials', async () => {
  respondWith(
    feature({
      ...city,
      name: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
    }),
  )

  await expect(searchPlaces('mum & co', signal)).resolves.toEqual([
    {
      id: 'R1',
      name: 'Mumbai',
      region: 'Maharashtra, India',
      latitude: 19.05,
      longitude: 72.87,
    },
  ])
  const [url, options] = fetchMock.mock.calls[0] ?? []
  expect(url).toContain('q=mum+%26+co')
  expect(new Headers(options?.headers).has('Authorization')).toBe(false)
})

it('merges places that would look identical in the list', async () => {
  const jaipur = { ...city, name: 'Jaipur', country: 'India' }
  respondWith(
    feature({ ...jaipur, osm_id: 1, state: 'Rajasthan' }),
    feature({ ...jaipur, osm_id: 2, state: 'West Bengal' }),
    feature({ ...jaipur, osm_id: 3, state: 'West Bengal' }),
  )

  const places = await searchPlaces('jaipur', signal)
  expect(places.map(({ id }) => id)).toEqual(['R1', 'R2'])
})

it('skips unusable results and rejects an unexpected response', async () => {
  respondWith(null, feature(city), feature({ name: 'x' }, 'bad'))
  await expect(searchPlaces('x', signal)).resolves.toEqual([])

  fetchMock.mockResolvedValue(Response.json({ message: 'busy' }))
  await expect(searchPlaces('x', signal)).rejects.toThrow('Unexpected response')
})

it('returns the city, not the address, at a position', async () => {
  respondWith(
    feature({
      osm_key: 'shop',
      osm_value: 'bakery',
      name: 'A bakery',
      city: 'Mumbai',
      country: 'India',
    }),
  )

  const position = { latitude: 19.08, longitude: 72.88 }
  await expect(findPlaceAt(position, signal)).resolves.toEqual({
    id: 'R1',
    name: 'Mumbai',
    region: 'India',
    ...position,
  })
})
