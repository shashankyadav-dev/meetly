import { beforeEach, expect, it, vi } from 'vitest'
import { createPhotoRater } from '../../src/lib/vision.ts'

const client = vi.hoisted(() => ({
  initialize: vi.fn(),
  batchAnnotateImages: vi.fn(),
}))
const createClient = vi.hoisted(() => vi.fn())
vi.mock('@google-cloud/vision', () => ({ ImageAnnotatorClient: createClient }))

const photo = Buffer.from('photo')
const annotation = {
  adult: 'VERY_UNLIKELY',
  racy: 'POSSIBLE',
  violence: 'UNLIKELY',
  medical: 'UNKNOWN',
  spoof: 'VERY_LIKELY',
}
const unavailable = {
  status: 503,
  code: 'photo_moderation_unavailable',
  message: expect.not.stringContaining('secret'),
}

beforeEach(() => {
  vi.resetAllMocks()
  // A regular function, because it is called with `new`.
  createClient.mockImplementation(function () {
    return client
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('returns the ratings that matter, within a time limit', async () => {
  client.batchAnnotateImages.mockResolvedValue([
    { responses: [{ safeSearchAnnotation: annotation, error: null }] },
  ])
  expect(await createPhotoRater()(photo)).toEqual({
    adult: 'VERY_UNLIKELY',
    racy: 'POSSIBLE',
    violence: 'UNLIKELY',
  })
  expect(client.batchAnnotateImages).toHaveBeenCalledExactlyOnceWith(
    {
      requests: [
        {
          image: { content: photo },
          features: [{ type: 'SAFE_SEARCH_DETECTION' }],
        },
      ],
    },
    { timeout: 8000 },
  )
})

it.each([
  ['an error for the photo', [{ error: { message: 'secret' }, safeSearchAnnotation: annotation }]],
  ['no annotation', [{ safeSearchAnnotation: null, error: null }]],
  ['an empty response', []],
  ['no response', undefined],
  ['an unknown rating', [{ safeSearchAnnotation: { ...annotation, adult: 'UNKNOWN' } }]],
  ['a missing rating', [{ safeSearchAnnotation: { ...annotation, violence: undefined } }]],
])('refuses %s', async (_case, responses) => {
  client.batchAnnotateImages.mockResolvedValue([{ responses }])
  await expect(createPhotoRater()(photo)).rejects.toMatchObject(unavailable)
  expect(console.error).toHaveBeenCalledOnce()
})

it('reports a failed request without details, which go to the log', async () => {
  client.batchAnnotateImages.mockRejectedValue(new Error('secret quota'))
  await expect(createPhotoRater()(photo)).rejects.toMatchObject(unavailable)
  expect(console.error).toHaveBeenCalledWith(
    expect.stringContaining('secret quota'),
  )
})

it('sends nothing without credentials, and recovers once they work', async () => {
  client.batchAnnotateImages.mockResolvedValue([
    { responses: [{ safeSearchAnnotation: annotation }] },
  ])
  client.initialize.mockRejectedValueOnce(new Error('secret path'))
  const ratePhoto = createPhotoRater()
  await expect(ratePhoto(photo)).rejects.toMatchObject(unavailable)
  expect(client.batchAnnotateImages).not.toHaveBeenCalled()

  await ratePhoto(photo)
  await ratePhoto(photo)
  // A new client after the failure, then the same one.
  expect(createClient).toHaveBeenCalledTimes(2)
})
