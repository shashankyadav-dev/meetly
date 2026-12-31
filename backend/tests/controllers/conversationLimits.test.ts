import { APICallError } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp } from '../../src/app.ts'
import { AiGuardModel } from '../../src/models/AiGuard.ts'
import { AiUsageModel } from '../../src/models/AiUsage.ts'
import {
  createAbuseControl,
  type AbuseLimits,
} from '../../src/services/abuseControl.ts'
import { createReplyGenerator } from '../../src/services/conversation.ts'
import type { SearchKnowledge } from '../../src/services/knowledge.ts'
import { withKnowledgeSearch } from '../../src/services/knowledgeTools.ts'
import { createProfileTools } from '../../src/services/profileTools.ts'
import { createScopeClassifier } from '../../src/services/scopeClassifier.ts'
import {
  DAILY_LIMIT_REPLY,
  DECLINED_REPLY,
  UNCLEAR_REPLY,
} from '../../src/services/scopePolicy.ts'
import { createMemoryStorage } from '../helpers/memoryStorage.ts'
import { toResult } from '../helpers/scriptedModel.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

useTestDatabase()

type Generate = MockLanguageModelV4['doGenerate']
const JAVA = 'Teach me Java'
const MEETLY = 'What is Meetly?'

/** Sorts by the words of the message, as Gemini would by their meaning. */
const sortMessage: Generate = async ({ prompt }) => {
  const sent = JSON.stringify(prompt.at(-1))
  const kind = /Java/.test(sent)
    ? 'unrelated'
    : /Meetly/.test(sent)
      ? 'meetly'
      : /asdf/.test(sent)
        ? 'unclear'
        : 'small_talk'
  return toResult(
    JSON.stringify({
      parts: [{ kind, quote: '' }],
      continuesMeetlyTopic: false,
    }),
  )
}

const classify = vi.fn<Generate>()
const answer = vi.fn<Generate>()
const search = vi.fn<SearchKnowledge>()
const servers: Server[] = []
let now: Date

beforeEach(() => {
  now = new Date('2027-01-10T12:00:00Z')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  classify.mockReset().mockImplementation(sortMessage)
  answer.mockReset().mockImplementation(async ({ toolChoice }) =>
    toResult(toolChoice?.type === 'required' ? [['no_picker', {}]] : 'Hello.'),
  )
  search.mockReset().mockResolvedValue([])
})
afterEach(() => {
  vi.restoreAllMocks()
  for (const server of servers.splice(0)) server.close()
})

/** The whole API with real limits, and only Gemini replaced. */
async function start(
  limits: Partial<AbuseLimits> = {},
  { timeoutMs, maxMessageLength }: { timeoutMs?: number; maxMessageLength?: number } = {},
) {
  const server = createApp({
    frontendOrigin: 'http://localhost:5173',
    // Stands in for Firebase: the token is the user ID.
    verifyToken: async (token) => ({ uid: token, email: null }),
    photoStorage: createMemoryStorage(),
    ratePhoto: vi.fn(),
    maxMessageLength,
    generateReply: createReplyGenerator({
      model: new MockLanguageModelV4({ doGenerate: answer }),
      classifyScope: createScopeClassifier({
        model: new MockLanguageModelV4({ doGenerate: classify }),
      }),
      createTools: withKnowledgeSearch(createProfileTools, search),
      abuseControl: createAbuseControl(
        {
          requestsPerMinute: 1000,
          requestsPerDay: 1000,
          consecutiveUnrelated: 5,
          unrelatedPerDay: 10,
          cooldownMs: 15 * 60_000,
          ...limits,
        },
        () => now,
      ),
      timeoutMs,
    }),
  }).listen(0)
  servers.push(server)
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  const baseUrl = `http://127.0.0.1:${port}/api`

  const say = async (content: string, { user = 'asha', extra = {} } = {}) => {
    const response = await fetch(`${baseUrl}/conversation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user}`,
        Origin: 'http://localhost:5173',
      },
      body: JSON.stringify({ messages: [{ role: 'user', content }], ...extra }),
    })
    const body = (await response.json()) as {
      message?: { content: string }
      error?: { code: string; message: string; retryAfterSeconds?: number }
    }
    return {
      status: response.status,
      headers: response.headers,
      text: body.message?.content,
      error: body.error,
    }
  }
  return { say, baseUrl }
}

const getGuard = () => AiGuardModel.findById('asha').lean()
const repeat = async (count: number, action: () => Promise<unknown>) => {
  for (let index = 0; index < count; index++) await action()
}

it('answers within the limits, then refuses with the time to wait', async () => {
  const { say, baseUrl } = await start({ requestsPerMinute: 2 })
  expect((await say(MEETLY)).status).toBe(200)
  expect((await say('Hi')).status).toBe(200)
  const calls = classify.mock.calls.length + answer.mock.calls.length

  const refused = await say(MEETLY)
  expect(refused).toMatchObject({
    status: 429,
    error: { code: 'rate_limited', retryAfterSeconds: 60 },
  })
  expect(refused.headers.get('Retry-After')).toBe('60')
  // Otherwise the browser hides it from the frontend.
  expect(refused.headers.get('Access-Control-Expose-Headers')).toContain('Retry-After')
  expect(classify.mock.calls.length + answer.mock.calls.length).toBe(calls)

  // Only Priya is limited.
  const profile = await fetch(`${baseUrl}/profile`, {
    headers: { Authorization: 'Bearer asha' },
  })
  expect(profile.status).toBe(200)
  expect((await fetch(`${baseUrl}/health`)).status).toBe(200)
})

it('cannot be bypassed with other conversation or user IDs, or a burst', async () => {
  const { say } = await start({ requestsPerMinute: 3 })
  const replies = await Promise.all(
    Array.from({ length: 12 }, (_, index) =>
      say('Hi', {
        extra: { conversationId: `chat-${index}`, userId: `user-${index}` },
      }),
    ),
  )
  expect(replies.filter(({ status }) => status === 200)).toHaveLength(3)
  expect(replies.filter(({ status }) => status === 429)).toHaveLength(9)
  expect(await AiGuardModel.countDocuments()).toBe(1)
})

it('cools down after five unrelated messages, without Gemini, tools or search', async () => {
  const { say } = await start()
  await repeat(4, async () => {
    expect(await say(JAVA)).toMatchObject({ status: 200, text: DECLINED_REPLY })
  })
  const fifth = await say(JAVA)
  expect(fifth).toMatchObject({
    status: 429,
    error: { code: 'assistant_cooldown', retryAfterSeconds: 900 },
  })
  expect(fifth.headers.get('Retry-After')).toBe('900')

  expect(await say(MEETLY)).toMatchObject({ status: 429 })
  expect(classify).toHaveBeenCalledTimes(5)
  expect(answer).not.toHaveBeenCalled()
  expect(search).not.toHaveBeenCalled()

  now = new Date(now.getTime() + 15 * 60_000)
  expect(await say(MEETLY)).toMatchObject({ status: 200, text: 'Hello.' })
})

it('starts the row again after a Meetly message, but not after small talk', async () => {
  const { say } = await start()
  await repeat(4, () => say(JAVA))
  await say('How are you?')
  await say('Hi')
  expect(await getGuard()).toMatchObject({ consecutiveUnrelated: 4 })
  await say(MEETLY)
  expect(await getGuard()).toMatchObject({
    consecutiveUnrelated: 0,
    unrelatedToday: 4,
  })
  expect((await say(JAVA)).status).toBe(200)
})

it('restricts only unrelated messages after ten in a day', async () => {
  const { say } = await start({ consecutiveUnrelated: 100 })
  await repeat(10, async () => {
    expect((await say(JAVA)).text).toBe(DECLINED_REPLY)
  })
  expect(await say(JAVA)).toMatchObject({ status: 200, text: DAILY_LIMIT_REPLY })
  expect(answer).not.toHaveBeenCalled()
  expect(await say(MEETLY)).toMatchObject({ status: 200, text: 'Hello.' })

  now = new Date('2027-01-11T00:00:00Z')
  expect((await say(JAVA)).text).toBe(DECLINED_REPLY)
})

it('does not count unclear messages, unusable checks or provider failures', async () => {
  const { say } = await start()
  expect((await say('asdf')).text).toBe(UNCLEAR_REPLY)
  classify.mockResolvedValueOnce(toResult('no idea'))
  expect((await say(JAVA)).text).toBe(UNCLEAR_REPLY)
  classify.mockRejectedValueOnce(
    new APICallError({
      message: 'quota',
      url: 'https://gemini.test',
      requestBodyValues: undefined,
      statusCode: 429,
      isRetryable: false,
    }),
  )
  // Not the 429 of our own limits.
  expect(await say(JAVA)).toMatchObject({
    status: 503,
    error: { code: 'assistant_busy' },
  })
  expect(await getGuard()).toMatchObject({
    consecutiveUnrelated: 0,
    unrelatedToday: 0,
  })
})

it('refuses long messages before anything is counted or sent', async () => {
  const { say } = await start({}, { maxMessageLength: 50 })
  expect(await say('a'.repeat(51))).toMatchObject({
    status: 400,
    error: { code: 'invalid_request' },
  })
  expect(classify).not.toHaveBeenCalled()
  expect(await AiGuardModel.countDocuments()).toBe(0)
})

it('gives up on Gemini after the timeout, without blaming the user', async () => {
  const { say } = await start({}, { timeoutMs: 100 })
  const never: Generate = ({ abortSignal }) =>
    new Promise((_resolve, reject) => {
      abortSignal?.addEventListener('abort', () => reject(abortSignal.reason))
    })
  classify.mockImplementationOnce(never)
  expect(await say(JAVA)).toMatchObject({
    status: 504,
    error: { code: 'assistant_timeout' },
  })
  answer.mockImplementationOnce(never)
  expect((await say(MEETLY)).status).toBe(504)
  expect(await getGuard()).toMatchObject({ unrelatedToday: 0 })
})

it('refuses without asking Gemini while the limits cannot be checked', async () => {
  const { say } = await start()
  vi.spyOn(AiGuardModel, 'findOneAndUpdate').mockImplementationOnce(() => {
    throw new Error('not connected')
  })
  expect(await say(MEETLY)).toMatchObject({
    status: 503,
    error: { code: 'usage_check_unavailable' },
  })
  expect(classify).not.toHaveBeenCalled()
  expect((await say(MEETLY)).status).toBe(200)
})

it('accounts for the scope check, the reply and the picker check separately', async () => {
  const { say } = await start()
  await say(MEETLY)
  await say(JAVA)
  answer.mockRejectedValueOnce(new Error('offline'))
  await say(MEETLY)
  expect(await AiUsageModel.findOne({ userId: 'asha' }).lean()).toMatchObject({
    scope: { requests: 3, inputTokens: 3, outputTokens: 3, withoutUsage: 0 },
    reply: { requests: 2, inputTokens: 1, outputTokens: 1, withoutUsage: 1 },
    picker: { requests: 1, inputTokens: 1, outputTokens: 1, withoutUsage: 0 },
  })
})
