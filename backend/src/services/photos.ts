import { randomUUID } from 'node:crypto'
import { HttpError } from '../lib/HttpError.ts'
import { logPhotoStep } from '../lib/photoDiagnostics.ts'
import type { PhotoStorage } from '../lib/photoStorage.ts'
import { preparePhoto } from '../lib/preparePhoto.ts'
import type { RatePhoto } from '../lib/vision.ts'
import { moderatePhoto } from './photoModeration.ts'
import {
  addProfilePhoto,
  hasProfilePhoto,
  markProfileCompleted,
  removeProfilePhoto,
  type ProfileStatus,
} from './profile.ts'

const photoNotFound = () =>
  new HttpError(404, 'photo_not_found', 'This photo does not exist.')

/** Refuses a photo with forbidden content, and one that could not be rated. */
async function requireAllowedPhoto(
  ratePhoto: RatePhoto,
  photo: Buffer,
  uploadId: string,
): Promise<void> {
  logPhotoStep('rating_started', { uploadId })
  const ratings = await ratePhoto(photo)
  const result = moderatePhoto(ratings)
  logPhotoStep('decided', { uploadId, ...ratings, ...result })
  if (result.status === 'rejected') {
    throw new HttpError(
      422,
      'photo_rejected',
      'This photo can’t be used in a profile.',
      result.reasons,
    )
  }
}

/**
 * Stores a photo and adds it to the profile of the user. Every signed-in user
 * can load stored photos, so nothing is stored before it is allowed.
 */
export async function uploadPhoto(
  storage: PhotoStorage,
  ratePhoto: RatePhoto,
  userId: string,
  upload: Buffer,
): Promise<{ photoId: string; status: ProfileStatus }> {
  // Only for the log: unrelated to the photo ID and the user.
  const uploadId = randomUUID().slice(0, 8)
  logPhotoStep('received', { uploadId, bytes: upload.length })
  const photo = await preparePhoto(upload)
  logPhotoStep('prepared', { uploadId, bytes: photo.length })
  await requireAllowedPhoto(ratePhoto, photo, uploadId)
  const photoId = randomUUID()
  await storage.save(photoId, photo)
  logPhotoStep('stored', { uploadId })
  try {
    const status = await addProfilePhoto(userId, photoId)
    logPhotoStep('added_to_profile', { uploadId })
    return { photoId, status }
  } catch (error) {
    // No profile refers to the file, so nobody could ever delete it. If this
    // fails too, the storage has logged it and the first error still counts.
    await storage.remove(photoId).catch(() => {
      console.error(`Photo ${photoId} is left over in the storage`)
    })
    throw error
  }
}

export async function loadPhoto(
  storage: PhotoStorage,
  photoId: string,
): Promise<Buffer> {
  const photo = await storage.load(photoId)
  if (!photo) throw photoNotFound()
  return photo
}

/**
 * Completes the profile if every requirement is met and the photo files really
 * exist. Lost photos are taken out of the profile, so the user can replace them.
 */
export function completeProfile(
  storage: PhotoStorage,
  userId: string,
): Promise<ProfileStatus> {
  return markProfileCompleted(userId, async ({ completed }) => {
    const photos = completed.find(({ dataType }) => dataType === 'photos')
    const photoIds = Array.isArray(photos?.value)
      ? photos.value.map(String)
      : []
    const checks = await Promise.all(
      photoIds.map(async (photoId) => ({
        photoId,
        exists: await storage.exists(photoId),
      })),
    )
    const lost = checks.filter(({ exists }) => !exists)
    for (const { photoId } of lost) {
      console.warn(`Photo ${photoId} is missing in the storage`)
      await removeProfilePhoto(userId, photoId)
    }
    return lost.length === 0
  })
}

/** Deletes a photo from the user's own profile and from the storage. */
export async function deleteOwnPhoto(
  storage: PhotoStorage,
  userId: string,
  photoId: string,
): Promise<ProfileStatus> {
  if (!(await hasProfilePhoto(userId, photoId))) throw photoNotFound()
  // The file first: if this fails, the user still sees the photo and can try
  // again. The other way round it would stay online unnoticed.
  await storage.remove(photoId)
  return removeProfilePhoto(userId, photoId)
}
