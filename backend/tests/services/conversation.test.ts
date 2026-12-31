import { APICallError } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { beforeEach, expect, it, vi } from 'vitest'
import { createReplyGenerator } from '../../src/services/conversation.ts'
import { noLimits, permitEverything } from '../helpers/scope.ts'

type Generate = MockLanguageModelV4['doGenerate']
type Result = Awaited<ReturnType<Generate>>

const result = (
  text: string,
  finishReason: Result['finishReason']['unified'] = 'stop',
): Result => ({
  content: text ? [{ type: 'text', text }] : [],
  finishReason: { unified: finishReason, raw: undefined },
  usage: {
    inputTokens: {
      total: 1,
      noCache: 1,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  },
  warnings: [],
})

const callError = (statusCode: number, isRetryable = false) =>
  new APICallError({
    message: 'provider detail',
    url: 'https://gemini.test',
    requestBodyValues: { contents: 'private message' },
    statusCode,
    isRetryable,
  })

const createTools = async () => ({
  tools: {},
  profileSummary: '{}',
  outcome: {
    picker: null,
    bioToShow: null,
    isPaused: false,
    canStillSave: false,
    stopMessage: null,
  },
  createPickerCheck: async () => null,
  findStopMessage: () => null,
  findUnshownBio: async () => null,
  findBioReview: async () => null,
  hasStarted: false,
  isComplete: false,
})
const messages = [{ role: 'user' as const, content: 'Hello' }]
const replyWith = (doGenerate: Generate, timeoutMs?: number) =>
  createReplyGenerator({
    model: new MockLanguageModelV4({ doGenerate }),
    createTools,
    classifyScope: permitEverything,
    abuseControl: noLimits,
    timeoutMs,
  })('user-1', messages)

beforeEach(() => {
  vi.restoreAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('sends the instructions and the whole conversation to the model', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: async () => result('Tell me more.'),
  })
  const reply = await createReplyGenerator({
    model,
    createTools,
    classifyScope: permitEverything,
    abuseControl: noLimits,
  })('user-1', [
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello!' },
    { role: 'user', content: 'I like hiking' },
  ])

  expect(reply).toEqual({
    text: 'Tell me more.',
    picker: null,
    bio: null,
  })
  expect(model.doGenerateCalls[0]?.prompt).toMatchObject([
    { role: 'system', content: expect.stringContaining('You are Priya') },
    {
      role: 'user',
      content: [{ text: expect.stringContaining('current profile') }],
    },
    { role: 'user', content: [{ text: 'Hi' }] },
    { role: 'assistant', content: [{ text: 'Hello!' }] },
    { role: 'user', content: [{ text: 'I like hiking' }] },
  ])
})

it('opens the conversation for Priya to greet the user', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: async () => result('Hi, I’m Priya.'),
  })
  const generateReply = createReplyGenerator({
    model,
    createTools,
    classifyScope: permitEverything,
    abuseControl: noLimits,
  })
  const profile = {
    role: 'user',
    content: [{ text: expect.stringContaining('current profile') }],
  }
  const opening = {
    role: 'user',
    content: [{ text: expect.stringContaining('Greet me') }],
  }

  await generateReply('user-1', [])
  await generateReply('user-1', [{ role: 'assistant', content: 'Hi!' }, ...messages])

  const prompts = model.doGenerateCalls.map(({ prompt }) => prompt.slice(1))
  expect(prompts).toMatchObject([
    [profile, opening],
    [profile, opening, { role: 'assistant' }, { role: 'user' }],
  ])
})

it.each([
  ['an invalid API key', 400, 502, 'assistant_unavailable'],
  ['an unknown model', 404, 502, 'assistant_unavailable'],
  ['a reached quota', 429, 503, 'assistant_busy'],
  ['an overloaded provider', 503, 503, 'assistant_busy'],
])('reports %s without details', async (_case, statusCode, status, code) => {
  const reply = replyWith(async () => {
    throw callError(statusCode)
  })
  await expect(reply).rejects.toMatchObject({ status, code })
  await expect(reply).rejects.not.toThrow('provider detail')
})

it('logs provider failures without the conversation', async () => {
  await replyWith(async () => {
    throw callError(400)
  }).catch(() => {})
  const logged = JSON.stringify(vi.mocked(console.error).mock.calls)
  expect(logged).toContain('provider detail')
  expect(logged).not.toContain('private message')
})

it('retries a temporary failure', async () => {
  const doGenerate = vi
    .fn<Generate>()
    .mockRejectedValueOnce(callError(503, true))
    .mockResolvedValueOnce(result('Back again.'))
  expect(await replyWith(doGenerate)).toMatchObject({ text: 'Back again.' })
})

it('gives up after the timeout', async () => {
  const neverAnswers: Generate = ({ abortSignal }) =>
    new Promise((_resolve, reject) => {
      abortSignal?.addEventListener('abort', () => reject(abortSignal.reason))
    })
  await expect(replyWith(neverAnswers, 20)).rejects.toMatchObject({
    status: 504,
    code: 'assistant_timeout',
  })
})

it('gives up when the timeout passes between retries', async () => {
  const alwaysFails: Generate = async () => {
    throw callError(503, true)
  }
  await expect(replyWith(alwaysFails, 20)).rejects.toMatchObject({
    status: 504,
  })
})

it.each([
  ['blocked', result('', 'content-filter'), 422, 'reply_blocked'],
  ['empty', result(''), 502, 'assistant_unavailable'],
  ['broken off', result('Half a', 'other'), 502, 'assistant_unavailable'],
])('reports %s replies', async (_case, response, status, code) => {
  await expect(replyWith(async () => response)).rejects.toMatchObject({
    status,
    code,
  })
})
