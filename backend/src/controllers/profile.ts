import type { RequestHandler } from 'express'
import { z } from 'zod'
import { parseBody } from '../lib/parseBody.ts'
import type { PhotoStorage } from '../lib/photoStorage.ts'
import { completeProfile } from '../services/photos.ts'
import {
  approveBio,
  getProfileStatus,
  saveBio,
  updateProfile,
} from '../services/profile.ts'

const MAX_UPDATED_FIELDS = 50

/** The values are checked by the service, one by one. */
const updatesSchema = z
  .record(z.string(), z.unknown())
  .refine((updates) => Object.keys(updates).length > 0, 'Must not be empty')
  .refine(
    (updates) => Object.keys(updates).length <= MAX_UPDATED_FIELDS,
    `Must have at most ${MAX_UPDATED_FIELDS} fields`,
  )

const bioSchema = z.object({ text: z.string() })

export const showProfile: RequestHandler = async (_request, response) => {
  response.json(await getProfileStatus(response.locals.user.uid))
}

export const patchProfile: RequestHandler = async (request, response) => {
  const updates = parseBody(updatesSchema, request)
  response.json(await updateProfile(response.locals.user.uid, updates))
}

export const putBio: RequestHandler = async (request, response) => {
  const { text } = parseBody(bioSchema, request)
  response.json(await saveBio(response.locals.user.uid, text))
}

/** The body names the bio the user has seen, which may be outdated. */
export const postBioApproval: RequestHandler = async (request, response) => {
  const { text } = parseBody(bioSchema, request)
  response.json(await approveBio(response.locals.user.uid, text))
}

/** `completedAt` in the response tells whether the profile is complete now. */
export const postCompletion =
  (storage: PhotoStorage): RequestHandler =>
  async (_request, response) => {
    response.json(await completeProfile(storage, response.locals.user.uid))
  }
