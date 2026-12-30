import type { RequestHandler } from 'express'
import { z } from 'zod'
import { HttpError } from '../lib/HttpError.ts'
import { PHOTO_TYPE, type PhotoStorage } from '../lib/photoStorage.ts'
import type { RatePhoto } from '../lib/vision.ts'
import { deleteOwnPhoto, loadPhoto, uploadPhoto } from '../services/photos.ts'

function parsePhotoId(value: unknown): string {
  const result = z.uuid().safeParse(value)
  if (result.success) return result.data
  throw new HttpError(400, 'invalid_request', 'The photo ID is not valid.')
}

export const postPhoto =
  (storage: PhotoStorage, ratePhoto: RatePhoto): RequestHandler =>
  async (request, response) => {
    const { uid } = response.locals.user
    response
      .status(201)
      .json(await uploadPhoto(storage, ratePhoto, uid, request.body))
  }

/** For every signed-in user: profiles are there to be seen by others. */
export const showPhoto =
  (storage: PhotoStorage): RequestHandler =>
  async (request, response) => {
    const photo = await loadPhoto(storage, parsePhotoId(request.params.photoId))
    response
      .type(PHOTO_TYPE)
      // A photo never changes, but it can be deleted.
      .set('Cache-Control', 'private, max-age=3600')
      .send(photo)
  }

export const deletePhoto =
  (storage: PhotoStorage): RequestHandler =>
  async (request, response) => {
    const { uid } = response.locals.user
    const photoId = parsePhotoId(request.params.photoId)
    response.json(await deleteOwnPhoto(storage, uid, photoId))
  }
