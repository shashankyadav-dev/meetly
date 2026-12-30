import { generateText } from 'ai'
import { afterEach, expect, it, vi } from 'vitest'
import { createGeminiEmbedder, createGeminiModel } from '../../src/lib/gemini.ts'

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

it('embeds documents and questions for retrieval, with the same dimensions', async () => {
  const fetchMock = vi.fn<typeof fetch>(async (url) =>
    Response.json(
      String(url).endsWith(':batchEmbedContents')
        ? { embeddings: [{ values: [1, 0] }, { values: [0, 1] }] }
        : { embedding: { values: [1, 1] } },
    ),
  )
  vi.stubGlobal('fetch', fetchMock)

  const embedder = createGeminiEmbedder({ apiKey: 'test-key' })
  expect(await embedder.embedDocuments(['One', 'Two'])).toEqual([[1, 0], [0, 1]])
  expect(await embedder.embedQuery('One?')).toEqual([1, 1])

  const requests = fetchMock.mock.calls.map(([url, options]) => ({
    url: String(url),
    key: new Headers(options?.headers).get('x-goog-api-key'),
    body: JSON.parse(String(options?.body)) as unknown,
  }))
  const shared = {
    model: 'models/gemini-embedding-001',
    outputDimensionality: 768,
  }
  expect(requests).toMatchObject([
    {
      url: expect.stringMatching(/\/gemini-embedding-001:batchEmbedContents$/),
      key: 'test-key',
      body: {
        requests: [
          { ...shared, taskType: 'RETRIEVAL_DOCUMENT' },
          { ...shared, taskType: 'RETRIEVAL_DOCUMENT' },
        ],
      },
    },
    {
      url: expect.stringMatching(/\/gemini-embedding-001:embedContent$/),
      key: 'test-key',
      body: { ...shared, taskType: 'RETRIEVAL_QUERY' },
    },
  ])
})
