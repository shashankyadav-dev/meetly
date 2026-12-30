import { beforeEach, expect, it, vi } from 'vitest'
import { fetchProfileDetails } from '../../src/api/profileDetails'
import { getAuthToken } from '../../src/lib/firebase'

vi.mock('../../src/lib/firebase', () => ({ getAuthToken: vi.fn() }))

const fetchMock = vi.fn<typeof fetch>()
const { signal } = new AbortController()

const validation = {
  choices: [
    { value: 'long_term', label: 'Long-term' },
    { value: 'men', label: 'Men' },
  ],
}

const respond = (body: object) =>
  fetchMock.mockResolvedValue(
    Response.json({ completed: [], missing: [], invalid: [], ...body }),
  )

async function load(dataType: string, value: unknown) {
  respond({ completed: [{ field: 'a', label: 'A', dataType, validation, value }] })
  return (await fetchProfileDetails(signal)).answered[0]
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(getAuthToken).mockResolvedValue('id-token')
})

it.each([
  ['text', 'Asha', { type: 'text', text: 'Asha' }],
  ['bio', 'I hike.', { type: 'text', text: 'I hike.' }],
  ['choice', 'long_term', { type: 'text', text: 'Long-term' }],
  ['choice', 'My own words', { type: 'text', text: 'My own words' }],
  ['choices', ['men', 'Chess'], { type: 'list', items: ['Men', 'Chess'] }],
  ['date_of_birth', '1996-04-12', { type: 'dateOfBirth', date: '1996-04-12' }],
  ['location', { name: 'Pune', region: 'India' }, { type: 'text', text: 'Pune, India' }],
  ['location', { name: 'Goa', region: '' }, { type: 'text', text: 'Goa' }],
  ['photos', ['id-a'], { type: 'photos', photoIds: ['id-a'] }],
])('reads a %s answer: %j', async (dataType, value, expected) => {
  expect(await load(dataType, value)).toEqual({
    field: 'a',
    label: 'A',
    ...expected,
  })
  expect(fetchMock.mock.calls[0]?.[0]).toBe('http://api.test/profile')
})

it.each([
  ['text', 5],
  ['choices', 'men'],
  ['date_of_birth', 'soon'],
  ['location', null],
  ['photos', [1]],
  ['unknown', 'x'],
])('refuses an unexpected %s answer', async (dataType, value) => {
  await expect(load(dataType, value)).rejects.toThrow('Unexpected')
})

it('refuses a response without details', async () => {
  fetchMock.mockResolvedValue(Response.json({}))
  await expect(fetchProfileDetails(signal)).rejects.toThrow('Unexpected')
})

it('lists open questions', async () => {
  respond({
    missing: [{ field: 'food', label: 'Food' }],
    invalid: [{ field: 'job', label: 'Job', value: 1 }],
  })
  expect((await fetchProfileDetails(signal)).open).toEqual([
    { field: 'job', label: 'Job', isOutdated: true },
    { field: 'food', label: 'Food', isOutdated: false },
  ])
})
