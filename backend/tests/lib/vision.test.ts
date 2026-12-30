import sharp from 'sharp'
import { beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createPhotoRater } from '../../src/lib/vision.ts'

const client = vi.hoisted(() => ({
  initialize: vi.fn(),
  batchAnnotateImages: vi.fn(),
}))
const createClient = vi.hoisted(() => vi.fn())
vi.mock('@google-cloud/vision', () => ({ ImageAnnotatorClient: createClient }))

// 100 x 50 pixels, so areas are easy to check.
let photo: Buffer
beforeAll(async () => {
  const image = { width: 100, height: 50, channels: 3, background: 'red' } as const
  photo = await sharp({ create: image }).webp().toBuffer()
})

const box = (left: number, top: number, right: number, bottom: number) => ({
  vertices: [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ],
})
const face = { detectionConfidence: 0.9, fdBoundingPoly: box(10, 10, 30, 35) }
const annotation = {
  adult: 'VERY_UNLIKELY',
  racy: 'POSSIBLE',
  violence: 'UNLIKELY',
  medical: 'UNKNOWN',
  spoof: 'VERY_LIKELY',
}
/** As the SDK returns it: what has not been found is an empty list or null. */
const response = {
  safeSearchAnnotation: annotation,
  faceAnnotations: [face],
  labelAnnotations: [{ description: 'Smile', score: 0.95 }],
  textAnnotations: [] as object[],
  fullTextAnnotation: null as object | null,
  error: null,
}
const createText = (...boundingBoxes: object[]) => ({
  // The whole text first, then every word again.
  textAnnotations: [{}, ...boundingBoxes.map(() => ({}))],
  fullTextAnnotation: {
    pages: [
      {
        blocks: [
          {
            paragraphs: [
              { words: boundingBoxes.map((boundingBox) => ({ boundingBox })) },
            ],
          },
        ],
      },
    ],
  },
})
const answerWith = (changes: object) =>
  client.batchAnnotateImages.mockResolvedValue([
    { responses: [{ ...response, ...changes }] },
  ])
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

it('asks for everything in one request, within a time limit', async () => {
  answerWith({})
  expect(await createPhotoRater()(photo)).toEqual({
    ratings: { adult: 'VERY_UNLIKELY', racy: 'POSSIBLE', violence: 'UNLIKELY' },
    faces: [{ confidence: 0.9, area: 0.1 }],
    labels: [{ name: 'Smile', score: 0.95 }],
    text: { words: 0, area: 0 },
  })
  expect(client.batchAnnotateImages).toHaveBeenCalledExactlyOnceWith(
    {
      requests: [
        {
          image: { content: photo },
          features: [
            { type: 'SAFE_SEARCH_DETECTION' },
            { type: 'FACE_DETECTION', maxResults: 20 },
            { type: 'LABEL_DETECTION', maxResults: 20 },
            { type: 'TEXT_DETECTION' },
          ],
        },
      ],
    },
    { timeout: 8000 },
  )
})

it('accepts an empty list of faces: there is none in the photo', async () => {
  answerWith({ faceAnnotations: [] })
  expect((await createPhotoRater()(photo)).faces).toEqual([])
})

it('counts only the part of a face inside the photo', async () => {
  const fdBoundingPoly = box(-20, -10, 50, 25)
  answerWith({ faceAnnotations: [{ ...face, fdBoundingPoly }] })
  expect((await createPhotoRater()(photo)).faces[0]?.area).toBe(0.25)
})

it('counts every word once, although Google returns the text twice', async () => {
  answerWith(createText(box(0, 0, 50, 10), box(50, 0, 100, 10)))
  expect((await createPhotoRater()(photo)).text).toEqual({ words: 2, area: 0.2 })
})

it.each<[string, object]>([
  ['an error for the photo', { error: { message: 'secret' } }],
  ['no SafeSearch annotation', { safeSearchAnnotation: null }],
  ['an unknown rating', { safeSearchAnnotation: { ...annotation, adult: 'UNKNOWN' } }],
  ['a missing rating', { safeSearchAnnotation: { ...annotation, violence: undefined } }],
  ['missing faces', { faceAnnotations: undefined }],
  ['null instead of faces', { faceAnnotations: null }],
  ['a face without confidence', { faceAnnotations: [{ ...face, detectionConfidence: null }] }],
  ['an impossible confidence', { faceAnnotations: [{ ...face, detectionConfidence: 1.5 }] }],
  ['a face that is no number', { faceAnnotations: [{ ...face, detectionConfidence: NaN }] }],
  ['a face without a position', { faceAnnotations: [{ ...face, fdBoundingPoly: null }] }],
  ['a face with an empty position', { faceAnnotations: [{ ...face, fdBoundingPoly: { vertices: [] } }] }],
  ['one broken face among good ones', { faceAnnotations: [face, {}] }],
  ['missing labels', { labelAnnotations: undefined }],
  ['no labels at all', { labelAnnotations: [] }],
  ['a label without a score', { labelAnnotations: [{ description: 'Smile' }] }],
  ['missing text', { fullTextAnnotation: undefined }],
  ['text in only one of its two forms', { textAnnotations: [{}] }],
  ['a word without a position', createText({})],
])('refuses %s', async (_case, changes) => {
  answerWith(changes)
  await expect(createPhotoRater()(photo)).rejects.toMatchObject(unavailable)
  expect(console.error).toHaveBeenCalledOnce()
})

it.each([
  ['an empty response', []],
  ['no response', undefined],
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
  answerWith({})
  client.initialize.mockRejectedValueOnce(new Error('secret path'))
  const ratePhoto = createPhotoRater()
  await expect(ratePhoto(photo)).rejects.toMatchObject(unavailable)
  expect(client.batchAnnotateImages).not.toHaveBeenCalled()

  await ratePhoto(photo)
  await ratePhoto(photo)
  // A new client after the failure, then the same one.
  expect(createClient).toHaveBeenCalledTimes(2)
})
