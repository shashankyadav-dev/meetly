import { z } from 'zod'

export interface Place {
  name: string
  region: string
  latitude: number
  longitude: number
  size: 'city' | 'town' | 'village'
}

/** Finds cities, towns and villages by name, best match first. */
export type FindPlaces = (query: string) => Promise<Place[]>

const SIZES = ['city', 'town', 'village'] as const
const MAX_RESULTS = 12
// Priya waits for this in the middle of a reply.
const TIMEOUT_MS = 4_000

const responseSchema = z.object({ features: z.array(z.unknown()) })
const featureSchema = z.object({
  properties: z.object({
    name: z.string().min(1),
    osm_value: z.enum(SIZES),
    state: z.string().default(''),
    country: z.string().default(''),
  }),
  geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
})

/**
 * Asks Photon, the OpenStreetMap search the location picker also uses. Its
 * public server is meant for light use: choose another one before launch.
 */
export const findPlaces: FindPlaces = async (query) => {
  const url = new URL('https://photon.komoot.io/api')
  url.searchParams.set('q', query)
  url.searchParams.set('lang', 'en')
  url.searchParams.set('limit', String(MAX_RESULTS))
  SIZES.forEach((size) => url.searchParams.append('osm_tag', `place:${size}`))

  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  // Without the URL, which says where a user lives.
  if (!response.ok) throw new Error(`Photon answered ${response.status}`)

  const { features } = responseSchema.parse(await response.json())
  return features.flatMap((feature) => {
    const { success, data } = featureSchema.safeParse(feature)
    if (!success) return []
    const { name, state, country, osm_value } = data.properties
    const [longitude, latitude] = data.geometry.coordinates
    return {
      name,
      region: [state, country].filter((part) => part && part !== name).join(', '),
      latitude,
      longitude,
      size: osm_value,
    }
  })
}
