import type { App } from 'firebase-admin/app'
import { getStorage } from 'firebase-admin/storage'
import { HttpError } from './HttpError.ts'

/** Where photo files are kept, by photo ID. */
export interface PhotoStorage {
  save: (photoId: string, photo: Buffer) => Promise<void>
  /** Null if there is no such photo. */
  load: (photoId: string) => Promise<Buffer | null>
  exists: (photoId: string) => Promise<boolean>
  /** Succeeds also if the photo is gone already. */
  remove: (photoId: string) => Promise<void>
}

export const PHOTO_TYPE = 'image/webp'

const isNotFound = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 404

/** Missing credentials, a wrong bucket or an outage. The log says which. */
function toStorageError(error: unknown): HttpError {
  console.error(
    `Firebase Storage failed: ${error instanceof Error ? error.message : 'unknown error'}`,
  )
  return new HttpError(
    503,
    'photo_storage_unavailable',
    'Photos are not available right now. Please try again later.',
  )
}

/**
 * Photos in the default bucket of the app. The files stay private: browsers
 * only get them through our API.
 */
export function createPhotoStorage(app: App): PhotoStorage {
  const bucket = getStorage(app).bucket()
  const getFile = (photoId: string) => bucket.file(`photos/${photoId}`)

  return {
    async save(photoId, photo) {
      try {
        await getFile(photoId).save(photo, {
          contentType: PHOTO_TYPE,
          // One request is enough for files this small.
          resumable: false,
        })
      } catch (error) {
        throw toStorageError(error)
      }
    },
    async load(photoId) {
      try {
        const [photo] = await getFile(photoId).download()
        return photo
      } catch (error) {
        if (isNotFound(error)) return null
        throw toStorageError(error)
      }
    },
    async exists(photoId) {
      try {
        const [exists] = await getFile(photoId).exists()
        return exists
      } catch (error) {
        throw toStorageError(error)
      }
    },
    async remove(photoId) {
      try {
        await getFile(photoId).delete({ ignoreNotFound: true })
      } catch (error) {
        throw toStorageError(error)
      }
    },
  }
}
