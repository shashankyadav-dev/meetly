import type { Coordinates } from '../lib/geolocation'
import { createApiClient } from './client'

export interface Place extends Coordinates {
  id: string
  name: string
  region: string
}

const MAX_RESULTS = 5
// Asks for more than are shown, because same-named villages are merged.
const REQUESTED_RESULTS = 12
const SETTLEMENT_TYPES = ['city', 'town', 'village']

/**
 * Photon, a search service for OpenStreetMap data. Its public server is meant
 * for light use: choose a paid or self-hosted service before launch.
 */
const requestPhoton = createApiClient({
  baseUrl: 'https://photon.komoot.io',
  // A third party must never receive our users' tokens.
  getAuthToken: () => Promise.resolve(null),
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const toText = (value: unknown) => (typeof value === 'string' ? value : '')

function parseFeature(feature: unknown): Place | null {
  if (!isRecord(feature)) return null
  const { properties, geometry } = feature
  if (!isRecord(properties) || !isRecord(geometry)) return null
  if (!Array.isArray(geometry.coordinates)) return null

  const [longitude, latitude]: unknown[] = geometry.coordinates
  // Results are either a settlement itself or something inside one.
  const isSettlement =
    properties.osm_key === 'place' &&
    SETTLEMENT_TYPES.includes(toText(properties.osm_value))
  const name = isSettlement
    ? toText(properties.name)
    : toText(properties.city) || toText(properties.county)
  if (!name || typeof latitude !== 'number' || typeof longitude !== 'number') {
    return null
  }

  const region = [toText(properties.state), toText(properties.country)]
    .filter((part) => part && part !== name)
    .join(', ')
  return {
    id: `${toText(properties.osm_type)}${String(properties.osm_id)}`,
    name,
    region,
    latitude,
    longitude,
  }
}

function parsePlaces(data: unknown): Place[] {
  if (!isRecord(data) || !Array.isArray(data.features)) {
    throw new Error('Unexpected response from the place search')
  }
  return data.features.map(parseFeature).filter((place) => place !== null)
}

/** Finds cities, towns and villages by name. */
export async function searchPlaces(
  query: string,
  signal: AbortSignal,
): Promise<Place[]> {
  const params = new URLSearchParams({
    q: query,
    lang: 'en',
    limit: String(REQUESTED_RESULTS),
  })
  // Not `layer=city`: that leaves out cities filed as districts, like Jaipur.
  SETTLEMENT_TYPES.forEach((type) => params.append('osm_tag', `place:${type}`))

  const places = await requestPhoton(`/api?${params.toString()}`, {
    signal,
    parse: parsePlaces,
  })
  // Users could not tell two places with the same name and region apart.
  const isFirstOfItsName = (place: Place, index: number) =>
    places.findIndex(
      ({ name, region }) => name === place.name && region === place.region,
    ) === index
  return places.filter(isFirstOfItsName).slice(0, MAX_RESULTS)
}

/** Finds the city at a position, or null where there is none. */
export async function findPlaceAt(
  { latitude, longitude }: Coordinates,
  signal: AbortSignal,
): Promise<Place | null> {
  const params = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    lang: 'en',
    limit: '1',
  })
  const [place] = await requestPhoton(`/reverse?${params.toString()}`, {
    signal,
    parse: parsePlaces,
  })
  // Keep the rounded position, not the exact address that was matched.
  return place ? { ...place, latitude, longitude } : null
}
