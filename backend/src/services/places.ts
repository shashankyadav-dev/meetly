import type { Place } from '../lib/places.ts'

const RANKS = { city: 3, town: 2, village: 1 }
const MAX_OPTIONS = 4

export const describePlace = ({ name, region }: Pick<Place, 'name' | 'region'>) =>
  [name, region].filter(Boolean).join(', ')

const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * Decides whether a typed place can only mean the best match. A larger place
 * wins over smaller ones with the same name, but not over one of its own size.
 */
export function choosePlace(
  query: string,
  places: Place[],
): { place: Place } | { options: string[] } {
  const [best] = places
  if (!best) return { options: [] }

  const rivals = places.filter(
    ({ name, region, size }) =>
      isSame(name, best.name) &&
      !isSame(region, best.region) &&
      RANKS[size] >= RANKS[best.size],
  )
  // Many words are the name of some village, such as "India" in Lithuania.
  const isObscure = best.size === 'village' && !query.includes(',')
  if (rivals.length === 0 && !isObscure) return { place: best }
  return {
    options: [
      ...new Set([best, ...rivals].map(describePlace)),
    ].slice(0, MAX_OPTIONS),
  }
}
