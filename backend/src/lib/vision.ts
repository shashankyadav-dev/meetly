import { ImageAnnotatorClient } from '@google-cloud/vision'
import sharp from 'sharp'
import { z } from 'zod'
import { HttpError } from './HttpError.ts'

/** From least to most likely. */
export const LIKELIHOODS = [
  'VERY_UNLIKELY',
  'UNLIKELY',
  'POSSIBLE',
  'LIKELY',
  'VERY_LIKELY',
] as const

// Google also has UNKNOWN, which is no rating: such a photo counts as unchecked.
const likelihood = z.enum(LIKELIHOODS)
const ratingsSchema = z.object({
  adult: likelihood,
  racy: likelihood,
  violence: likelihood,
})

/** How likely a photo shows each kind of content. */
export type PhotoRatings = z.infer<typeof ratingsSchema>

const share = z.number().min(0).max(1)
const boxSchema = z.object({
  vertices: z.array(z.object({ x: z.number(), y: z.number() })).min(3),
})
type Box = z.infer<typeof boxSchema>

/**
 * An empty list of faces is an answer: there is none. Anything that is missing
 * or malformed is not. Google cannot say "not checked" in a list, but every
 * checked photo has labels.
 */
const responseSchema = z
  .object({
    safeSearchAnnotation: ratingsSchema,
    faceAnnotations: z.array(
      z.object({ detectionConfidence: share, fdBoundingPoly: boxSchema }),
    ),
    labelAnnotations: z
      .array(z.object({ description: z.string().min(1), score: share }))
      .min(1),
    // Repeats the text of fullTextAnnotation, so its words are not counted.
    textAnnotations: z.array(z.unknown()),
    /** Null if there is no text. */
    fullTextAnnotation: z
      .object({
        pages: z.array(
          z.object({
            blocks: z.array(
              z.object({
                paragraphs: z.array(
                  z.object({
                    words: z.array(z.object({ boundingBox: boxSchema })),
                  }),
                ),
              }),
            ),
          }),
        ),
      })
      .nullable(),
  })
  .refine(
    ({ textAnnotations, fullTextAnnotation }) =>
      fullTextAnnotation !== null || textAnnotations.length === 0,
    { path: ['fullTextAnnotation'] },
  )

/** What a photo shows. Areas are shares of the photo, from 0 to 1. */
export interface PhotoAnalysis {
  ratings: PhotoRatings
  faces: { confidence: number; area: number }[]
  labels: { name: string; score: number }[]
  text: { words: number; area: number }
}

/** Rejects unless the photo has really been checked. */
export type RatePhoto = (photo: Buffer) => Promise<PhotoAnalysis>

const MAX_RESULTS = 20

// Includes retries. The SDK would try for ten minutes.
const TIMEOUT_MS = 8000

/** Missing credentials, a disabled API, a quota or an outage. The log says which. */
function toModerationError(error: unknown): HttpError {
  console.error(
    `Cloud Vision failed: ${error instanceof Error ? error.message : 'unknown error'}`,
  )
  return new HttpError(
    503,
    'photo_moderation_unavailable',
    'Photos can’t be checked right now. Please try again later.',
  )
}

function analyzeResponse(
  response: unknown,
  photo: { width: number; height: number },
): PhotoAnalysis {
  const result = responseSchema.safeParse(response)
  if (!result.success) {
    // Names only: the values describe the photo.
    const fields = result.error.issues.map(({ path }) => path.join('.'))
    throw new Error(`Missing or invalid: ${fields.join(', ') || 'response'}`)
  }

  const getArea = ({ vertices }: Box) => {
    // Google also places boxes partly outside the photo.
    const getLength = (values: number[], max: number) => {
      const inside = values.map((value) => Math.min(Math.max(value, 0), max))
      return Math.max(...inside) - Math.min(...inside)
    }
    const width = getLength(vertices.map(({ x }) => x), photo.width)
    const height = getLength(vertices.map(({ y }) => y), photo.height)
    return (width * height) / (photo.width * photo.height)
  }

  const { data } = result
  const words = (data.fullTextAnnotation?.pages ?? [])
    .flatMap(({ blocks }) => blocks)
    .flatMap(({ paragraphs }) => paragraphs)
    .flatMap((paragraph) => paragraph.words)
  return {
    ratings: data.safeSearchAnnotation,
    faces: data.faceAnnotations.map((face) => ({
      confidence: face.detectionConfidence,
      area: getArea(face.fdBoundingPoly),
    })),
    labels: data.labelAnnotations.map(({ description, score }) => ({
      name: description,
      score,
    })),
    text: {
      words: words.length,
      area: words.reduce((sum, word) => sum + getArea(word.boundingBox), 0),
    },
  }
}

/**
 * Checks photos with Google Cloud Vision, in one request per photo. The SDK
 * finds credentials the same way as Firebase does.
 */
export function createPhotoRater(): RatePhoto {
  let sharedClient: ImageAnnotatorClient | undefined

  const getClient = async () => {
    const client = (sharedClient ??= new ImageAnnotatorClient())
    try {
      // Without this, missing credentials also cause an unhandled rejection
      // inside the SDK, which stops the server.
      await client.initialize()
      return client
    } catch (error) {
      // The client would repeat this failure forever.
      if (sharedClient === client) sharedClient = undefined
      throw error
    }
  }

  return async (photo) => {
    try {
      const { width, height } = await sharp(photo).metadata()
      const client = await getClient()
      const [{ responses }] = await client.batchAnnotateImages(
        {
          requests: [
            {
              image: { content: photo },
              features: [
                { type: 'SAFE_SEARCH_DETECTION' },
                { type: 'FACE_DETECTION', maxResults: MAX_RESULTS },
                { type: 'LABEL_DETECTION', maxResults: MAX_RESULTS },
                { type: 'TEXT_DETECTION' },
              ],
            },
          ],
        },
        { timeout: TIMEOUT_MS },
      )
      const result = responses?.[0]
      // The SDK does not reject if only this photo has failed.
      if (result?.error) {
        throw new Error(result.error.message ?? 'The photo was not checked')
      }
      return analyzeResponse(result, { width, height })
    } catch (error) {
      throw toModerationError(error)
    }
  }
}
