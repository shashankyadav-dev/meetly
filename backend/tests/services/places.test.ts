import { expect, it } from 'vitest'
import type { Place } from '../../src/lib/places.ts'
import { choosePlace } from '../../src/services/places.ts'

const place = (size: Place['size'], name: string, region: string): Place => ({
  size,
  name,
  region,
  latitude: 1,
  longitude: 2,
})

// Shortened from what Photon answers.
it.each<[string, Place[], string]>([
  [
    'Bangalore',
    [
      place('city', 'Bengaluru', 'Karnataka, India'),
      place('village', 'Bangalori', 'Borno, Nigeria'),
    ],
    'Karnataka, India',
  ],
  [
    'Pune',
    [
      place('city', 'Pune', 'Maharashtra, India'),
      place('village', 'Pune', 'North Maluku, Indonesia'),
    ],
    'Maharashtra, India',
  ],
  [
    'Rampur, Uttar Pradesh',
    [
      place('town', 'Rampur', 'Uttar Pradesh, India'),
      place('village', 'Rampur', 'Uttar Pradesh, India'),
    ],
    'Uttar Pradesh, India',
  ],
  [
    'Hampi, Karnataka',
    [place('village', 'Hampi', 'Karnataka, India')],
    'Karnataka, India',
  ],
])('takes the clear match for %s', (query, places, region) => {
  expect(choosePlace(query, places)).toMatchObject({ place: { region } })
})

it('offers the choice between places of the same size', () => {
  expect(
    choosePlace('Hyderabad', [
      place('city', 'Hyderabad', 'Telangana, India'),
      place('city', 'Hyderabad', 'Sindh, Pakistan'),
      place('village', 'Hyderabad', 'Gilgit-Baltistan, Pakistan'),
    ]),
  ).toEqual({
    options: ['Hyderabad, Telangana, India', 'Hyderabad, Sindh, Pakistan'],
  })
})

it('does not take a larger place further down for the best match', () => {
  const result = choosePlace('Aurangabad', [
    place('town', 'Aurangabad', 'West Bengal, India'),
    place('city', 'Aurangabad', 'Bihar, India'),
  ])
  expect(result).toHaveProperty('options.length', 2)
})

it('takes no village by its name alone, and nothing for no result', () => {
  expect(
    choosePlace('India', [place('village', 'India', 'Tauragė County, Lithuania')]),
  ).toHaveProperty('options')
  expect(choosePlace('qwzxasd', [])).toEqual({ options: [] })
})
