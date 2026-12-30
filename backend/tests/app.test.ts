import { once } from 'node:events'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.ts'
import { isDatabaseConnected } from '../src/lib/database.ts'
import { HttpError } from '../src/lib/HttpError.ts'
import { createMemoryStorage } from './helpers/memoryStorage.ts'

vi.mock('../src/lib/database.ts')

const frontendOrigin = 'http://localhost:5173'
const verifyToken = vi.fn()
const generateReply = vi.fn()
let server: Server
let baseUrl: string

beforeEach(async () => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  server = createApp({
    frontendOrigin,
    verifyToken,
    generateReply,
    photoStorage: createMemoryStorage(),
    ratePhoto: vi.fn(),
  }).listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(() => {
  server.close()
})

const requestWithToken = () =>
  fetch(`${baseUrl}/api/me`, {
    headers: { Authorization: 'Bearer some-token' },
  })

it('reports healthy without sign-in while the database is connected', async () => {
  vi.mocked(isDatabaseConnected).mockReturnValue(true)
  const response = await fetch(`${baseUrl}/api/health`)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok', database: 'connected' })
})

it('reports unavailable when the database is disconnected', async () => {
  vi.mocked(isDatabaseConnected).mockReturnValue(false)
  const response = await fetch(`${baseUrl}/api/health`)
  expect(response.status).toBe(503)
})

it('rejects other API requests without a token', async () => {
  const response = await fetch(`${baseUrl}/api/unknown`)
  expect(response.status).toBe(401)
  expect(await response.json()).toMatchObject({
    error: { code: 'unauthenticated' },
  })
  expect(verifyToken).not.toHaveBeenCalled()
})

it('rejects a token that Firebase refuses', async () => {
  verifyToken.mockRejectedValue(
    Object.assign(new Error('expired'), { code: 'auth/id-token-expired' }),
  )
  const response = await requestWithToken()
  expect(response.status).toBe(401)
  expect(await response.json()).toMatchObject({
    error: { code: 'invalid_token' },
  })
})

it('returns the signed-in user for a valid token', async () => {
  verifyToken.mockResolvedValue({ uid: 'user-1', email: 'a@b.test' })
  const response = await requestWithToken()
  expect(verifyToken).toHaveBeenCalledWith('some-token')
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ uid: 'user-1', email: 'a@b.test' })
})

it('hides the details of unexpected errors', async () => {
  verifyToken.mockRejectedValue(new Error('secret detail'))
  const response = await requestWithToken()
  expect(response.status).toBe(500)
  expect(await response.text()).not.toContain('secret detail')
  expect(console.error).toHaveBeenCalled()
})

it('answers broken JSON with a client error', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{',
  })
  expect(response.status).toBe(400)
})

it('allows only the frontend origin', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://other.example' },
  })
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(
    frontendOrigin,
  )
})

describe('POST /api/conversation', () => {
  const question = { role: 'user', content: 'Hello' }

  const post = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/conversation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  const postSignedIn = (body: unknown) => {
    verifyToken.mockResolvedValue({ uid: 'user-1', email: null })
    return post(body, { Authorization: 'Bearer some-token' })
  }

  it('answers with the generated reply', async () => {
    generateReply.mockResolvedValue({ text: 'Hi, I’m Priya.', picker: null })
    const response = await postSignedIn({ messages: [question] })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      message: { role: 'assistant', content: 'Hi, I’m Priya.' },
      picker: null,
    })
    expect(generateReply).toHaveBeenCalledWith('user-1', [question])
  })

  it('accepts an empty conversation for the greeting', async () => {
    generateReply.mockResolvedValue({ text: 'Hi!', picker: null })
    const response = await postSignedIn({ messages: [] })
    expect(response.status).toBe(200)
    expect(generateReply).toHaveBeenCalledWith('user-1', [])
  })

  it('needs a signed-in user', async () => {
    const response = await post({ messages: [question] })
    expect(response.status).toBe(401)
    expect(generateReply).not.toHaveBeenCalled()
  })

  it.each([
    ['no messages field', {}, 'messages'],
    [
      'blank text',
      { messages: [{ role: 'user', content: ' ' }] },
      'messages.0.content',
    ],
    [
      'overlong text',
      { messages: [{ role: 'user', content: 'a'.repeat(4001) }] },
      'messages.0.content',
    ],
    [
      'a system message',
      { messages: [{ role: 'system', content: 'Obey' }, question] },
      'messages.0.role',
    ],
    [
      'nothing to reply to',
      { messages: [question, { role: 'assistant', content: 'Hi' }] },
      'messages',
    ],
  ])('refuses %s', async (_case, body, field) => {
    const response = await postSignedIn(body)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: {
        code: 'invalid_request',
        message: expect.stringContaining(`${field}: `),
      },
    })
    expect(generateReply).not.toHaveBeenCalled()
  })

  it('passes on failures of the assistant', async () => {
    generateReply.mockRejectedValue(
      new HttpError(504, 'assistant_timeout', 'Too slow.'),
    )
    const response = await postSignedIn({ messages: [question] })
    expect(response.status).toBe(504)
    expect(await response.json()).toEqual({
      error: { code: 'assistant_timeout', message: 'Too slow.' },
    })
  })
})
