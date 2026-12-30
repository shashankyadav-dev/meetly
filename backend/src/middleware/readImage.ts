import express, { type RequestHandler } from 'express'
import { HttpError } from '../lib/HttpError.ts'

// The photo picker of the frontend has the same limits.
const parseImage = express.raw({
  type: ['image/jpeg', 'image/png', 'image/webp'],
  limit: '10mb',
})

/** Reads an image sent as the request body itself, as a Buffer. */
export const readImage: RequestHandler = (request, response, next) => {
  parseImage(request, response, (error?: unknown) => {
    if (error) {
      next(error)
    } else if (Buffer.isBuffer(request.body) && request.body.length > 0) {
      next()
    } else {
      next(
        new HttpError(
          415,
          'unsupported_photo_type',
          'Send a JPG, PNG or WebP photo.',
        ),
      )
    }
  })
}
