import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createAnswerSchema } from '../../src/schemas/profileAnswer.ts'
import { profileRequirementSchema } from '../../src/schemas/profileRequirement.ts'
import { initialRequirements } from '../../src/seeds/profileRequirements.ts'

const check = (field: string, value: unknown) => {
  const requirement = initialRequirements.find((item) => item.field === field)
  return createAnswerSchema(
    profileRequirementSchema.parse(requirement),
  ).safeParse(value)
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-29T12:00:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
})

it.each([
  ['firstName', '  Asha ', 'Asha'],
  ['dateOfBirth', '2008-12-29', '2008-12-29'],
  ['gender', 'Woman', 'woman'],
  ['relationshipIntention', 'Marriage', 'Marriage'],
  ['interests', ['Hiking', 'hiking', 'Chess'], ['hiking', 'Chess']],
  ['dealBreakers', ['None'], ['none']],
  [
    'location',
    { name: 'Pune', region: '', latitude: 18.52043, longitude: 73.85674 },
    { name: 'Pune', region: '', latitude: 18.52, longitude: 73.86 },
  ],
  ['photos', ['a', 'b'], ['a', 'b']],
])('accepts %s %j', (field, value, stored) => {
  expect(check(field, value)).toEqual({ success: true, data: stored })
})

it.each([
  ['blank text', 'firstName', '  '],
  ['overlong text', 'firstName', 'a'.repeat(51)],
  ['a user under 18', 'dateOfBirth', '2008-12-30'],
  ['an impossible date', 'dateOfBirth', '1996-02-30'],
  ['an implausible age', 'dateOfBirth', '1900-01-01'],
  ['an unknown choice', 'gender', 'other'],
  ['no choices', 'partnerGenderPreference', []],
  ['one value for several choices', 'partnerGenderPreference', 'men'],
  ['"None" with others', 'dealBreakers', ['none', 'smoking']],
  ['coordinates off the map', 'location', { name: 'X', region: '', latitude: 91, longitude: 0 }],
  ['a location without coordinates', 'location', 'Mumbai'],
  ['no photos', 'photos', []],
  ['too many photos', 'photos', ['1', '2', '3', '4', '5', '6', '7']],
  ['repeated photos', 'photos', ['1', '1']],
  ['a photo link', 'photos', ['https://other.example/a.jpg']],
])('refuses %s', (_case, field, value) => {
  expect(check(field, value).success).toBe(false)
})
