import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AiGuardModel } from '../../src/models/AiGuard.ts'
import {
  createAbuseControl,
  type AbuseLimits,
} from '../../src/services/abuseControl.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

useTestDatabase()

const limits: AbuseLimits = {
  requestsPerMinute: 20,
  requestsPerDay: 200,
  consecutiveUnrelated: 5,
  unrelatedPerDay: 10,
  cooldownMs: 15 * 60_000,
}
let now: Date
const wait = (ms: number) => {
  now = new Date(now.getTime() + ms)
}
const createControl = (changes: Partial<AbuseLimits> = {}) =>
  createAbuseControl({ ...limits, ...changes }, () => now)

beforeEach(() => {
  now = new Date('2027-01-10T12:00:00Z')
})
afterEach(() => {
  vi.restoreAllMocks()
})

const times = <T>(count: number, action: () => Promise<T>) =>
  Promise.allSettled(Array.from({ length: count }, action))
const countAccepted = (results: PromiseSettledResult<unknown>[]) =>
  results.filter(({ status }) => status === 'fulfilled').length

it('admits 20 requests in a minute and says when the next one is possible', async () => {
  const { admit } = createControl()
  await admit('asha')
  wait(10_000)
  for (let count = 0; count < 19; count++) await admit('asha')

  await expect(admit('asha')).rejects.toMatchObject({
    status: 429,
    code: 'rate_limited',
    // When the first one is a minute old.
    retryAfterSeconds: 50,
  })
  await expect(admit('ravi')).resolves.toBeUndefined()

  wait(50_000)
  await admit('asha')
  await expect(admit('asha')).rejects.toMatchObject({ retryAfterSeconds: 10 })
})

it('does not extend the wait with refused requests', async () => {
  const { admit } = createControl({ requestsPerMinute: 1 })
  await admit('asha')
  wait(30_000)
  await times(5, () => admit('asha'))
  wait(30_000)
  await expect(admit('asha')).resolves.toBeUndefined()
})

it('admits no more in a burst, also of a new user and on several servers', async () => {
  const servers = [createControl(), createControl()]
  const results = await Promise.all(
    servers.map(({ admit }) => times(30, () => admit('asha'))),
  )
  expect(countAccepted(results.flat())).toBe(20)
  // Refused, not failed.
  for (const result of results.flat()) {
    if (result.status === 'rejected') {
      expect(result.reason).toMatchObject({ code: 'rate_limited' })
    }
  }
})

it('has a daily budget that starts again at midnight UTC', async () => {
  const { admit } = createControl({ requestsPerDay: 3 })
  now = new Date('2027-01-10T23:50:00Z')
  expect(countAccepted(await times(10, () => admit('asha')))).toBe(3)
  await expect(admit('asha')).rejects.toMatchObject({
    status: 429,
    code: 'daily_budget_reached',
    retryAfterSeconds: 600,
  })
  wait(599_000)
  await expect(admit('asha')).rejects.toMatchObject({ retryAfterSeconds: 1 })
  wait(1_000)
  await expect(admit('asha')).resolves.toBeUndefined()
})

const expectCooldown = (action: Promise<unknown>, retryAfterSeconds: number) =>
  expect(action).rejects.toMatchObject({
    status: 429,
    code: 'assistant_cooldown',
    message: expect.stringContaining('Meetly'),
    retryAfterSeconds,
  })

it('starts a cooldown with the fifth unrelated message in a row', async () => {
  const { admit, countUnrelated } = createControl()
  for (let count = 0; count < 4; count++) {
    expect(await countUnrelated('asha')).toEqual({ isOverDailyLimit: false })
  }
  await admit('asha')
  await expectCooldown(countUnrelated('asha'), 900)

  wait(899_000)
  await expectCooldown(admit('asha'), 1)
  await expect(admit('ravi')).resolves.toBeUndefined()

  wait(1_000)
  await expect(admit('asha')).resolves.toBeUndefined()
  // The count starts again, so one more message is no new cooldown.
  await expect(countUnrelated('asha')).resolves.toBeDefined()
})

it('starts counting again after a Meetly message, but not the daily total', async () => {
  const { countUnrelated, resetUnrelated } = createControl({ unrelatedPerDay: 7 })
  for (let round = 0; round < 2; round++) {
    for (let count = 0; count < 4; count++) {
      const isLast = round === 1 && count === 3
      expect(await countUnrelated('asha')).toEqual({ isOverDailyLimit: isLast })
    }
    await resetUnrelated('asha')
  }
  now = new Date('2027-01-11T00:00:00Z')
  expect(await countUnrelated('asha')).toEqual({ isOverDailyLimit: false })
})

it('does not end a cooldown early for a message that was on its way', async () => {
  const { admit, countUnrelated, resetUnrelated } = createControl()
  await times(5, () => countUnrelated('asha'))
  await resetUnrelated('asha')
  await expectCooldown(admit('asha'), 900)
})

it('counts every one of simultaneous unrelated messages', async () => {
  const { countUnrelated } = createControl()
  const results = await times(8, () => countUnrelated('asha'))
  // The fifth starts the cooldown, which refuses the rest.
  expect(countAccepted(results)).toBe(4)
  expect(await AiGuardModel.findById('asha').lean()).toMatchObject({
    unrelatedToday: 8,
  })
})

it('refuses while the storage fails, and works again right after', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { admit } = createControl()
  vi.spyOn(AiGuardModel, 'findOneAndUpdate').mockImplementationOnce(() => {
    throw new Error('not connected')
  })
  await expect(admit('asha')).rejects.toMatchObject({
    status: 503,
    code: 'usage_check_unavailable',
  })
  expect(JSON.stringify(log.mock.calls)).not.toContain('asha')
  await expect(admit('asha')).resolves.toBeUndefined()
})
