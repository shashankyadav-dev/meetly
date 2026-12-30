export interface DateParts {
  year: number
  /** 1 to 12. */
  month: number
  day: number
}

export function getDaysInMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this one.
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** Whole years between the date and today, in the user's time zone. */
export function getAge({ year, month, day }: DateParts, today: Date): number {
  const currentMonth = today.getMonth() + 1
  const hadBirthday =
    currentMonth > month || (currentMonth === month && today.getDate() >= day)
  return today.getFullYear() - year - (hadBirthday ? 0 : 1)
}

/** Formats as YYYY-MM-DD, which has no time zone to shift the day. */
export function toIsoDate({ year, month, day }: DateParts): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${year}-${pad(month)}-${pad(day)}`
}

const longDate = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeZone: 'UTC',
})

/** Formats YYYY-MM-DD for reading, such as "12 April 1996 (30 years old)". */
export function formatDateOfBirth(isoDate: string, today: Date): string {
  const [year = 0, month = 0, day = 0] = isoDate.split('-').map(Number)
  const age = getAge({ year, month, day }, today)
  return `${longDate.format(Date.UTC(year, month - 1, day))} (${age} years old)`
}
