import { describe, expect, it } from 'vitest'
import {
  formatDateOfBirth,
  getAge,
  getDaysInMonth,
  toIsoDate,
} from '../../src/lib/dateOfBirth'

describe('getAge', () => {
  const birth = { year: 2000, month: 6, day: 15 }

  it.each([
    ['the day before the birthday', new Date(2018, 5, 14), 17],
    ['on the birthday', new Date(2018, 5, 15), 18],
    ['in an earlier month', new Date(2018, 0, 31), 17],
    ['in a later month', new Date(2018, 11, 1), 18],
  ])('is right %s', (_when, today, age) => {
    expect(getAge(birth, today)).toBe(age)
  })

  it('counts 29 February birthdays from 1 March in other years', () => {
    const leapDay = { year: 2000, month: 2, day: 29 }
    expect(getAge(leapDay, new Date(2018, 1, 28))).toBe(17)
    expect(getAge(leapDay, new Date(2018, 2, 1))).toBe(18)
  })
})

it.each([
  [2024, 2, 29],
  [2023, 2, 28],
  [2023, 4, 30],
  [2023, 12, 31],
])('%i-%i has %i days', (year, month, days) => {
  expect(getDaysInMonth(year, month)).toBe(days)
})

it('pads ISO dates', () => {
  expect(toIsoDate({ year: 1995, month: 3, day: 7 })).toBe('1995-03-07')
})

it('formats a date of birth with the age', () => {
  expect(formatDateOfBirth('1996-04-01', new Date(2026, 2, 31))).toBe(
    '1 April 1996 (29 years old)',
  )
})
