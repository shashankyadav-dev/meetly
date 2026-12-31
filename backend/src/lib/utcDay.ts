const DAY_MS = 24 * 60 * 60_000

/** The UTC day of a time, as YYYY-MM-DD. */
export const toUtcDay = (time: Date): string => time.toISOString().slice(0, 10)

/** When the next UTC day starts. */
export const getNextUtcDay = (time: Date): Date =>
  new Date((Math.floor(time.getTime() / DAY_MS) + 1) * DAY_MS)
