import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, createApiClient } from '../../src/api/client'

const fetchMock = vi.fn<typeof fetch>()

const createClient = (token: string | null = null) =>
  createApiClient({
    baseUrl: 'http://api.test',
    getAuthToken: async () => token,
  })

const identity = (data: unknown) => data

function sentHeaders(): Headers {
  return new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createApiClient', () => {
  it('sends the token and JSON body, and returns the parsed response', async () => {
    fetchMock.mockResolvedValue(Response.json({ id: 1 }, { status: 201 }))

    const result = await createClient('token')('/items', {
      method: 'POST',
      body: { name: 'a' },
      parse: (data) => ({ wrapped: data }),
    })

    expect(result).toEqual({ wrapped: { id: 1 } })
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/items',
      expect.objectContaining({ method: 'POST', body: '{"name":"a"}' }),
    )
    expect(sentHeaders().get('Authorization')).toBe('Bearer token')
    expect(sentHeaders().get('Content-Type')).toBe('application/json')
  })

  it('omits the Authorization header when signed out', async () => {
    fetchMock.mockResolvedValue(Response.json({}))

    await createClient()('/items', { parse: identity })

    expect(sentHeaders().has('Authorization')).toBe(false)
  })

  it('retries a rejected token once with a fresh one', async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({}, { status: 401 }),
    )
    const getAuthToken = vi.fn(async (fresh: boolean) =>
      fresh ? 'fresh' : 'stale',
    )
    const request = createApiClient({ baseUrl: '', getAuthToken })

    await expect(request('/items', { parse: identity })).rejects.toMatchObject({
      status: 401,
    })

    const sentTokens = fetchMock.mock.calls.map(([, options]) =>
      new Headers(options?.headers).get('Authorization'),
    )
    expect(sentTokens).toEqual(['Bearer stale', 'Bearer fresh'])
  })

  it('handles empty responses', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    await expect(
      createClient()('/items/1', { method: 'DELETE', parse: identity }),
    ).resolves.toBeUndefined()
  })

  it('throws ApiError with status and body on failure', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ message: 'Not found' }, { status: 404 }),
    )

    const error: unknown = await createClient()('/items/1', {
      parse: identity,
    }).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 404, body: { message: 'Not found' } })
  })

  it('propagates network and response validation errors', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(createClient()('/x', { parse: identity })).rejects.toThrow(
      'Failed to fetch',
    )

    fetchMock.mockResolvedValueOnce(Response.json({}))
    await expect(
      createClient()('/x', {
        parse: () => {
          throw new Error('Invalid payload')
        },
      }),
    ).rejects.toThrow('Invalid payload')
  })
})
