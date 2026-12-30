import { ApiError } from './client'
import { apiRequest } from './index'
import { isRecord } from './parse'

function parsePhotoId(data: unknown): string {
  if (
    typeof data === 'object' &&
    data !== null &&
    'photoId' in data &&
    typeof data.photoId === 'string'
  ) {
    return data.photoId
  }
  throw new Error('Unexpected photo response')
}

/** Stores a photo, adds it to the user's profile and returns its ID. */
export const uploadProfilePhoto = (
  photo: File,
  signal: AbortSignal,
): Promise<string> =>
  apiRequest('/profile/photos', {
    method: 'POST',
    body: photo,
    signal,
    parse: parsePhotoId,
  })

/**
 * Why the photo check refused a photo or could not decide on it, such as
 * `no_face`. Null if the upload failed for another reason.
 */
export function getRejectionReasons(error: unknown): string[] | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null
  const details = isRecord(error.body) ? error.body.error : undefined
  const reasons = isRecord(details) ? details.reasons : undefined
  return Array.isArray(reasons)
    ? reasons.filter((reason) => typeof reason === 'string')
    : []
}

function parsePhoto(data: unknown): Blob {
  if (data instanceof Blob) return data
  throw new Error('Unexpected photo response')
}

export const fetchPhoto = (
  photoId: string,
  signal: AbortSignal,
): Promise<Blob> =>
  apiRequest(`/photos/${encodeURIComponent(photoId)}`, {
    signal,
    parse: parsePhoto,
  })

export const deleteProfilePhoto = (
  photoId: string,
  signal: AbortSignal,
): Promise<void> =>
  apiRequest(`/profile/photos/${encodeURIComponent(photoId)}`, {
    method: 'DELETE',
    signal,
    parse: () => undefined,
  })
