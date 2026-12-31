import { APICallError } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { beforeEach, expect, it, vi } from 'vitest'
import { createScopeClassifier } from '../../src/services/scopeClassifier.ts'
import { toResult } from '../helpers/scriptedModel.ts'

const input = { lastReply: 'What do you do?', message: 'Teach me Java' }

const createModel = (text: string, finishReason?: 'content-filter') =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      ...toResult(text),
      ...(finishReason && {
        finishReason: { unified: finishReason, raw: undefined },
      }),
    }),
  })
const answer = (kind: string, quote = '') =>
  JSON.stringify({ parts: [{ kind, quote }], continuesMeetlyTopic: false })

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('classifies with one request, without tools and with the message as data', async () => {
  const model = createModel(answer('unrelated'))
  const decision = await createScopeClassifier({ model })(input)

  expect(decision.scope).toBe('unrelated')
  expect(model.doGenerateCalls).toHaveLength(1)
  const [call] = model.doGenerateCalls
  expect(call?.tools ?? []).toEqual([])
  expect(call?.responseFormat).toMatchObject({ type: 'json' })
  const [system, user] = call?.prompt ?? []
  // The user's words are never part of the instructions.
  expect(JSON.stringify(system)).not.toContain('Teach me Java')
  expect(user).toMatchObject({
    role: 'user',
    content: [
      {
        text: JSON.stringify({
          priyaSaid: 'What do you do?',
          userMessage: 'Teach me Java',
        }),
      },
    ],
  })
})

it('uses the allowlist', async () => {
  const classify = createScopeClassifier({
    model: createModel(answer('date_places')),
    allowedTopics: ['date_places'],
  })
  expect((await classify(input)).scope).toBe('allowed_product_adjacent')
})

it('makes no request for a plain greeting', async () => {
  const model = createModel(answer('unrelated'))
  const decision = await createScopeClassifier({ model })({
    ...input,
    message: 'Hi!',
  })
  expect(decision).toMatchObject({ scope: 'meetly_related', message: 'Hi!' })
  expect(model.doGenerateCalls).toHaveLength(0)
})

it.each(['Sure, that is allowed.', '{"parts":[{"kind":"allowed"}]}', ''])(
  'permits nothing when the answer is unusable: %j',
  async (text) => {
    const decision = await createScopeClassifier({ model: createModel(text) })(input)
    expect(decision).toMatchObject({ scope: 'ambiguous', message: '' })
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('Java')
  },
)

it('reports a blocked message as blocked', async () => {
  const classify = createScopeClassifier({
    model: createModel('', 'content-filter'),
  })
  await expect(classify(input)).rejects.toMatchObject({
    status: 422,
    code: 'reply_blocked',
  })
})

it('passes provider failures on instead of permitting the message', async () => {
  const error = new APICallError({
    message: 'quota',
    url: 'https://gemini.test',
    requestBodyValues: undefined,
    statusCode: 429,
    isRetryable: false,
  })
  const model = new MockLanguageModelV4({
    doGenerate: async () => {
      throw error
    },
  })
  await expect(createScopeClassifier({ model })(input)).rejects.toBe(error)
})
