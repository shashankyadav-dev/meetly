import { afterEach, expect, it, vi } from 'vitest'
import { findPlaces } from '../../src/lib/places.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

const feature = (properties: object, coordinates: unknown = [77.59, 12.97]) => ({
  properties,
  geometry: { coordinates },
})

it('finds places by name, and skips results it cannot use', async () => {
  const fetchMock = vi.fn<typeof fetch>(async () =>
    Response.json({
      features: [
        feature({
          name: 'Bengaluru',
          osm_value: 'city',
          state: 'Karnataka',
          country: 'India',
        }),
        feature({ name: 'Singapore', osm_value: 'city', country: 'Singapore' }),
        feature({ name: 'No position', osm_value: 'city' }, []),
        feature({ osm_value: 'village' }),
      ],
    }),
  )
  vi.stubGlobal('fetch', fetchMock)

  expect(await findPlaces('Bangalore, India')).toEqual([
    {
      name: 'Bengaluru',
      region: 'Karnataka, India',
      latitude: 12.97,
      longitude: 77.59,
      size: 'city',
    },
    expect.objectContaining({ name: 'Singapore', region: '' }),
  ])
  const url = new URL(String(fetchMock.mock.calls[0]?.[0]))
  expect(url.searchParams.get('q')).toBe('Bangalore, India')
  expect(url.searchParams.getAll('osm_tag')).toEqual([
    'place:city',
    'place:town',
    'place:village',
  ])
})

it('fails without naming the place', async () => {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 429 }))
  await expect(findPlaces('Pune')).rejects.toThrow(/^Photon answered 429$/)
  vi.stubGlobal('fetch', async () => Response.json({ message: 'Pune?' }))
  await expect(findPlaces('Pune')).rejects.not.toThrow('Pune')
})
