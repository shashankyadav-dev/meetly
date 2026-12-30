import { beforeEach, expect, it, vi } from 'vitest'
import {
  getReplyProblem,
  requestPriyaReply,
  type ChatMessage,
} from '../../src/api/chat'
import { ApiError } from '../../src/api/client'
import { getAuthToken } from '../../src/lib/firebase'

vi.mock('../../src/lib/firebase', () => ({ getAuthToken: vi.fn() }))

const fetchMock = vi.fn<typeof fetch>()
const { signal } = new AbortController()
const message = (
  sender: ChatMessage['sender'],
  text: string,
): ChatMessage => ({ id: text, sender, text })

const sentMessages = (): { role: string; content: string }[] =>
  JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)).messages

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(
    Response.json({ message: { role: 'assistant', content: 'Hello!' }, picker: null, bio: null }),
  )
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(getAuthToken).mockResolvedValue('id-token')
})

it('sends the conversation as the signed-in user and returns the reply', async () => {
  const history = [message('priya', 'Hi'), message('user', 'Hey')]
  expect(await requestPriyaReply(history, signal)).toEqual({
    text: 'Hello!',
    picker: null,
    bio: null,
  })

  const [url, options] = fetchMock.mock.calls[0] ?? []
  expect(url).toBe('http://api.test/conversation')
  expect(options?.method).toBe('POST')
  expect(new Headers(options?.headers).get('Authorization')).toBe(
    'Bearer id-token',
  )
  expect(sentMessages()).toEqual([
    { role: 'assistant', content: 'Hi' },
    { role: 'user', content: 'Hey' },
  ])
})

it('keeps long conversations within the limits of the endpoint', async () => {
  const manyShort = Array.from({ length: 130 }, (_, i) =>
    message('user', String(i)),
  )
  await requestPriyaReply(manyShort, signal)
  expect(sentMessages()).toHaveLength(100)
  expect(sentMessages().at(-1)?.content).toBe('129')

  fetchMock.mockClear()
  fetchMock.mockResolvedValue(Response.json({ message: { content: 'Ok' }, picker: null, bio: null }))
  const longReplies = Array.from({ length: 8 }, () =>
    message('priya', 'a'.repeat(5000)),
  )
  await requestPriyaReply([...longReplies, message('user', 'End')], signal)
  const lengths = sentMessages().map(({ content }) => content.length)
  expect(lengths).toEqual([4000, 4000, 4000, 4000, 3])
})

it.each([
  [{ inputMethod: 'date_picker', validation: { minAge: 18 } }, { minAge: 18 }],
  [{ inputMethod: 'location_picker', validation: {} }, {}],
  [
    { inputMethod: 'location_picker', validation: {}, place: 'Pune' },
    { place: 'Pune' },
  ],
  [{ inputMethod: 'photo_upload', validation: { maxItems: 6 } }, { maxPhotos: 6 }],
  [
    {
      inputMethod: 'multi_select',
      validation: { choices: [{ value: 'a', label: 'A' }], maxItems: 3 },
    },
    {
      choices: [{ value: 'a', label: 'A', isExclusive: false }],
      maxChoices: 3,
    },
  ],
])('returns the requested picker %j', async (picker, limits) => {
  const data = { field: 'detail', label: 'Detail', ...picker }
  fetchMock.mockResolvedValue(
    Response.json({ message: { content: 'Choose' }, picker: data, bio: null }),
  )
  expect((await requestPriyaReply([], signal)).picker).toEqual({
    field: 'detail',
    label: 'Detail',
    inputMethod: picker.inputMethod,
    ...limits,
  })
})

it('returns a bio to decide on, and refuses a broken one', async () => {
  const respondWith = (bio: unknown) =>
    fetchMock.mockResolvedValue(
      Response.json({ message: { content: 'This?' }, picker: null, bio }),
    )
  respondWith({ text: 'I hike.', maxLength: 500 })
  const { bio } = await requestPriyaReply([], signal)
  expect(bio).toEqual({ text: 'I hike.', maxLength: 500 })
  respondWith({ text: 'I hike.' })
  await expect(requestPriyaReply([], signal)).rejects.toThrow('bio')
})

it('refuses an unknown picker', async () => {
  const picker = { field: 'a', label: 'A', inputMethod: 'x', validation: {} }
  fetchMock.mockResolvedValue(
    Response.json({ message: { content: 'Choose' }, picker }),
  )
  await expect(requestPriyaReply([], signal)).rejects.toThrow('picker')
})

it('refuses an unexpected response', async () => {
  fetchMock.mockResolvedValue(Response.json({ message: {} }))
  await expect(requestPriyaReply([], signal)).rejects.toThrow('Unexpected')
})

it.each([
  [new ApiError(422, null), /differently/, true],
  [new ApiError(503, null), /busy/, false],
  [new ApiError(504, null), /too long/, false],
  [new TypeError('offline'), /couldn’t reply/, false],
])('explains %s', (error, text, isBlocked) => {
  expect(getReplyProblem(error)).toEqual({
    message: expect.stringMatching(text),
    isBlocked,
  })
})
