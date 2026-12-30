import { apiRequest } from './index'
import { isRecord } from './parse'

export interface ProfileStatus {
  /** Whether every requirement is met. */
  isComplete: boolean
  /** Whether the backend has completed the profile, which opens the app. */
  isCompleted: boolean
}

function parseStatus(data: unknown): ProfileStatus {
  if (
    isRecord(data) &&
    typeof data.isComplete === 'boolean' &&
    (typeof data.completedAt === 'string' || data.completedAt === null)
  ) {
    return {
      isComplete: data.isComplete,
      isCompleted: data.completedAt !== null,
    }
  }
  throw new Error('Unexpected profile response')
}

export const fetchProfileStatus = (
  signal: AbortSignal,
): Promise<ProfileStatus> =>
  apiRequest('/profile', { signal, parse: parseStatus })

/** Completes the profile if the backend finds everything in place. */
export const completeProfile = (signal: AbortSignal): Promise<ProfileStatus> =>
  apiRequest('/profile/completion', {
    method: 'POST',
    signal,
    parse: parseStatus,
  })

interface AnswerResult {
  isSaved: boolean
}

function parseAnswerResult(data: unknown, field: string): AnswerResult {
  if (isRecord(data) && Array.isArray(data.saved)) {
    return { isSaved: data.saved.includes(field) }
  }
  throw new Error('Unexpected profile response')
}

/** Saves one answer. The backend checks it and may refuse it. */
export const saveProfileAnswer = (
  field: string,
  value: unknown,
  signal: AbortSignal,
): Promise<AnswerResult> =>
  apiRequest('/profile', {
    method: 'PATCH',
    body: { [field]: value },
    signal,
    parse: (data) => parseAnswerResult(data, field),
  })

/** Approves a suggested bio. Refused if there is a newer suggestion. */
export const approveBio = (
  text: string,
  signal: AbortSignal,
): Promise<ProfileStatus> =>
  apiRequest('/profile/bio/approval', {
    method: 'POST',
    body: { text },
    signal,
    parse: parseStatus,
  })

/** Saves a bio in the user's own words, which needs no approval. */
export const saveBio = (
  text: string,
  signal: AbortSignal,
): Promise<ProfileStatus> =>
  apiRequest('/profile/bio', {
    method: 'PUT',
    body: { text },
    signal,
    parse: parseStatus,
  })
