import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import {
  deleteProfilePhoto,
  getRejectionReasons,
  uploadProfilePhoto,
} from '../api/photos'
import { approveBio, saveBio, saveProfileAnswer } from '../api/profile'

const REFUSED = 'This can’t be used. Please choose again.'

const photoProblems: Record<number, string> = {
  400: 'can’t be used. Remove it and choose another photo.',
  409: 'doesn’t fit: your profile has all its photos. Remove it to go on.',
  413: 'is too large. Remove it and choose another photo.',
  415: 'can’t be used. Remove it and choose another photo.',
}

// The most serious reason first: only one is shown.
const rejectionProblems = [
  ['adult', 'seems to show nudity or sexual content.'],
  ['violence', 'seems to show violence.'],
  ['racy', 'seems too revealing for a profile.'],
  ['screenshot', 'seems to be a screenshot.'],
  ['document', 'seems to be a document.'],
  ['meme', 'seems to be a meme.'],
  ['no_face', 'doesn’t seem to show a face.'],
  // The check could not decide on these.
  ['unclear_face', 'doesn’t show a face clearly enough.'],
  ['possible_weapon', 'may show a weapon.'],
  ['possible_screenshot', 'may be a screenshot.'],
  ['possible_document', 'may be a document.'],
  ['possible_meme', 'may be a meme.'],
] as const

/** What to tell the user about a refused photo, if choosing another one helps. */
function describePhotoProblem(error: unknown): string | undefined {
  const reasons = getRejectionReasons(error)
  if (reasons) {
    const known = rejectionProblems.find(([reason]) => reasons.includes(reason))
    const problem = known?.[1] ?? 'doesn’t fit our photo rules.'
    return `${problem} Remove it and choose another photo.`
  }
  return error instanceof ApiError ? photoProblems[error.status] : undefined
}

/** Saves answers from pickers to the profile of the signed-in user. */
export function useSaveAnswer() {
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string>()
  // Set while saving, because state is too late to stop a double submission.
  const pendingRequest = useRef<AbortController>(null)
  // Photos stored by an attempt that failed later on, with their IDs.
  const storedPhotos = useRef(new Map<File, string>())

  useEffect(() => () => pendingRequest.current?.abort(), [])

  /** Runs one save at a time. The action returns a problem, if there is one. */
  const run = async (
    action: (signal: AbortSignal) => Promise<string | undefined>,
  ): Promise<boolean> => {
    if (pendingRequest.current) return false
    const request = new AbortController()
    pendingRequest.current = request
    setIsSaving(true)
    setError(undefined)

    let problem: string | undefined
    try {
      problem = await action(request.signal)
    } catch (reason) {
      if (request.signal.aborted) return false
      console.error('Could not save the answer', reason)
      problem = 'Couldn’t save this. Please try again.'
    }
    if (request.signal.aborted) return false
    setError(problem)
    pendingRequest.current = null
    setIsSaving(false)
    return problem === undefined
  }

  /** Returns whether the answer was saved. */
  const saveAnswer = (field: string, value: unknown): Promise<boolean> =>
    run(async (signal) => {
      const { isSaved } = await saveProfileAnswer(field, value, signal)
      return isSaved ? undefined : REFUSED
    })

  /**
   * Returns whether all photos were saved. Trying again continues where it
   * stopped, and deletes stored photos that are no longer chosen.
   */
  const savePhotos = (photos: File[]): Promise<boolean> =>
    run(async (signal) => {
      const stored = storedPhotos.current
      for (const [photo, photoId] of stored) {
        if (photos.includes(photo)) continue
        await deleteProfilePhoto(photoId, signal)
        stored.delete(photo)
      }
      // One after the other, which keeps their order.
      for (const photo of photos) {
        if (stored.has(photo)) continue
        try {
          stored.set(photo, await uploadProfilePhoto(photo, signal))
        } catch (reason) {
          const problem = describePhotoProblem(reason)
          if (!problem) throw reason
          return `${photo.name} ${problem}`
        }
      }
      return undefined
    })

  /** Returns whether the bio the user has seen is approved now. */
  const approveSuggestedBio = (text: string): Promise<boolean> =>
    run(async (signal) => {
      try {
        await approveBio(text, signal)
      } catch (reason) {
        if (!(reason instanceof ApiError) || reason.status !== 409) throw reason
        return 'This bio is no longer current. Ask for another one.'
      }
      return undefined
    })

  const saveOwnBio = (text: string): Promise<boolean> =>
    run(async (signal) => {
      try {
        await saveBio(text, signal)
      } catch (reason) {
        if (!(reason instanceof ApiError) || reason.status !== 400) throw reason
        return 'This bio can’t be used. Please change it.'
      }
      return undefined
    })

  return {
    isSaving,
    error,
    saveAnswer,
    savePhotos,
    approveBio: approveSuggestedBio,
    saveBio: saveOwnBio,
  }
}
