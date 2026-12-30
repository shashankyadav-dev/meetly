import { ImageAnnotatorClient } from '@google-cloud/vision'
import { z } from 'zod'
import { HttpError } from './HttpError.ts'
import { logPhotoStep } from './photoDiagnostics.ts'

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

/** Rejects unless the photo has really been rated. */
export type RatePhoto = (photo: Buffer) => Promise<PhotoRatings>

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

/**
 * Rates photos with Google Cloud Vision SafeSearch. The SDK finds credentials
 * the same way as Firebase does.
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
      const client = await getClient()
      logPhotoStep('vision_client_ready')
      const [{ responses }] = await client.batchAnnotateImages(
        {
          requests: [
            {
              image: { content: photo },
              features: [{ type: 'SAFE_SEARCH_DETECTION' }],
            },
          ],
        },
        { timeout: TIMEOUT_MS },
      )
      const result = responses?.[0]
      logPhotoStep('vision_responded', {
        hasError: Boolean(result?.error),
        hasAnnotation: Boolean(result?.safeSearchAnnotation),
      })
      // The SDK does not reject if only this photo has failed.
      if (result?.error) {
        throw new Error(result.error.message ?? 'The photo was not rated')
      }
      const ratings = ratingsSchema.safeParse(result?.safeSearchAnnotation)
      if (!ratings.success) throw new Error('The photo has no complete rating')
      return ratings.data
    } catch (error) {
      logPhotoStep('vision_failed')
      throw toModerationError(error)
    }
  }
}
