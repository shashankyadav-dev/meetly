export class ApiError extends Error {
  readonly status: number
  readonly body: unknown

  constructor(status: number, body: unknown) {
    super(`API request failed with status ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

interface ApiClientConfig {
  baseUrl: string
  /** Asked for a fresh token when the API rejects the current one. */
  getAuthToken: (forceRefresh: boolean) => Promise<string | null>
}

interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** Files are sent as they are, everything else as JSON. */
  body?: unknown
  signal?: AbortSignal
  /** Validates the untrusted response payload and converts it to T. */
  parse: (data: unknown) => T
}

async function readBody(response: Response): Promise<unknown> {
  const type = response.headers.get('content-type')
  if (type?.startsWith('image/')) return response.blob()
  const text = await response.text()
  if (!text) return undefined
  return type?.includes('json') ? JSON.parse(text) : text
}

export function createApiClient({ baseUrl, getAuthToken }: ApiClientConfig) {
  return async function request<T>(
    path: `/${string}`,
    { method = 'GET', body, signal, parse }: RequestOptions<T>,
  ): Promise<T> {
    const sendWith = (token: string | null) => {
      const headers = new Headers({ Accept: 'application/json' })
      if (token) headers.set('Authorization', `Bearer ${token}`)
      if (body instanceof Blob) headers.set('Content-Type', body.type)
      else if (body !== undefined) headers.set('Content-Type', 'application/json')
      return fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body:
          body === undefined || body instanceof Blob
            ? body
            : JSON.stringify(body),
        signal,
      })
    }

    const token = await getAuthToken(false)
    let response = await sendWith(token)
    // A wrong device clock can keep an expired token in use. Retry only once.
    if (response.status === 401 && token) {
      const freshToken = await getAuthToken(true)
      if (freshToken) response = await sendWith(freshToken)
    }
    const data = await readBody(response)

    if (!response.ok) throw new ApiError(response.status, data)
    return parse(data)
  }
}
