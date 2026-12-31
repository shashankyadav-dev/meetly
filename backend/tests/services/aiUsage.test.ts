import { generateText } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterEach, expect, it, vi } from 'vitest'
import { AiUsageModel } from '../../src/models/AiUsage.ts'
import { createUsageMeter, saveUsage } from '../../src/services/aiUsage.ts'
import { toResult } from '../helpers/scriptedModel.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

useTestDatabase()
afterEach(() => {
  vi.restoreAllMocks()
})

const today = new Date('2027-01-10T23:59:59Z')
const withUsage = (input?: number, output?: number, cached?: number) => {
  const result = toResult('Hi')
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      ...result,
      usage: {
        inputTokens: { ...result.usage.inputTokens, total: input, cacheRead: cached },
        outputTokens: { ...result.usage.outputTokens, total: output },
      },
    }),
  })
}

it('adds up requests and tokens by purpose and UTC day', async () => {
  const run = async (day: Date) => {
    const meter = createUsageMeter()
    for (const purpose of ['scope', 'reply', 'reply'] as const) {
      const model = meter.measure(withUsage(100, 7), purpose)
      await generateText({ model, prompt: 'Hi' })
    }
    await saveUsage('asha', meter, day)
  }
  // Also at the same time, for a user without any usage yet.
  await Promise.all([run(today), run(today)])
  await run(new Date('2027-01-11T00:00:00Z'))

  const usage = await AiUsageModel.find().sort({ day: 1 }).lean()
  expect(usage).toMatchObject([
    {
      userId: 'asha',
      day: '2027-01-10',
      scope: { requests: 2, inputTokens: 200, outputTokens: 14, withoutUsage: 0 },
      reply: { requests: 4, inputTokens: 400, outputTokens: 28, withoutUsage: 0 },
    },
    { day: '2027-01-11', scope: { requests: 1 }, reply: { requests: 2 } },
  ])
})

it('does not guess tokens that the provider does not report', async () => {
  const meter = createUsageMeter()
  await generateText({ model: meter.measure(withUsage(), 'scope'), prompt: 'Hi' })
  await generateText({ model: meter.measure(withUsage(5), 'scope'), prompt: 'Hi' })
  const failing = new MockLanguageModelV4({
    doGenerate: async () => {
      throw new Error('offline')
    },
  })
  await generateText({
    model: meter.measure(failing, 'scope'),
    prompt: 'Hi',
  }).catch(() => {})
  await saveUsage('asha', meter, today)
  expect(await AiUsageModel.findOne().lean()).toMatchObject({
    scope: { requests: 3, inputTokens: 5, outputTokens: 0, withoutUsage: 3 },
  })
})

it('writes nothing without a request, and never fails', async () => {
  await saveUsage('asha', createUsageMeter(), today)
  expect(await AiUsageModel.countDocuments()).toBe(0)

  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(AiUsageModel, 'updateOne').mockImplementation(() => {
    throw new Error('not connected')
  })
  const meter = createUsageMeter()
  await generateText({ model: meter.measure(withUsage(1, 1), 'reply'), prompt: 'Hi' })
  await expect(saveUsage('asha', meter, today)).resolves.toBeUndefined()
  expect(JSON.stringify(log.mock.calls)).not.toContain('asha')
})

it('adds up how many input tokens came from the cache', async () => {
  const meter = createUsageMeter()
  for (const cached of [80, undefined, 60]) {
    const model = meter.measure(withUsage(100, 7, cached), 'reply')
    await generateText({ model, prompt: 'Hi' })
  }
  await saveUsage('asha', meter, today)
  expect(await AiUsageModel.findOne().lean()).toMatchObject({
    reply: { inputTokens: 300, cachedInputTokens: 140, withoutUsage: 0 },
  })
})
