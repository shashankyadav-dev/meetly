import { expect, it, vi } from 'vitest'
import { createAbuseControl } from '../../src/services/abuseControl.ts'

// On purpose without a database, which Mongoose would wait 10 seconds for.
it('refuses at once without a database connection', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const control = createAbuseControl({
    requestsPerMinute: 20,
    requestsPerDay: 200,
    consecutiveUnrelated: 5,
    unrelatedPerDay: 10,
    cooldownMs: 900_000,
  })
  const startedAt = Date.now()
  for (const check of [
    control.admit,
    control.countUnrelated,
    control.resetUnrelated,
  ]) {
    await expect(check('asha')).rejects.toMatchObject({
      status: 503,
      code: 'usage_check_unavailable',
    })
  }
  expect(Date.now() - startedAt).toBeLessThan(1000)
})
