import { generateText } from 'ai'
import { afterEach, expect, it, vi } from 'vitest'
import { createGeminiModel } from '../../src/lib/gemini.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('calls the configured model, with the key in a header only', async () => {
  const fetchMock = vi.fn<typeof fetch>(async () =>
    Response.json({
      candidates: [
        {
          content: { role: 'model', parts: [{ text: 'Hello' }] },
          finishReason: 'STOP',
        },
      ],
    }),
  )
  vi.stubGlobal('fetch', fetchMock)

  const model = createGeminiModel({ apiKey: 'test-key', model: 'gemini-test' })
  const { text } = await generateText({ model, prompt: 'Hi' })

  expect(text).toBe('Hello')
  const [url, options] = fetchMock.mock.calls[0] ?? []
  expect(String(url)).toMatch(/\/models\/gemini-test:generateContent$/)
  expect(new Headers(options?.headers).get('x-goog-api-key')).toBe('test-key')
})

it('retries an overloaded provider, but not a reached quota', async () => {
  const countCalls = async (status: number) => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({ error: { code: status, message: 'No' } }, { status }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const model = createGeminiModel({ apiKey: 'test-key', model: 'gemini-test' })
    await generateText({ model, prompt: 'Hi', maxRetries: 1 }).catch(() => {})
    return fetchMock.mock.calls.length
  }

  expect(await countCalls(503)).toBe(2)
  expect(await countCalls(429)).toBe(1)
})
