import { apiRequest } from './index'
import { isRecord } from './parse'

export interface Profile {
  id: string
  /** Made up, not a person who could answer. */
  isDemo: boolean
  name: string
  age: number
  location: string
  interests: string[]
  bio: string | null
  photo: ProfilePhoto
}

export type ProfilePhoto =
  /** Loaded from the backend, which needs the user's token. */
  | { type: 'stored'; photoId: string }
  /** An illustration that is part of this app. */
  | { type: 'demo'; url: string }

function parsePhoto(data: unknown): ProfilePhoto {
  if (isRecord(data) && typeof data.id === 'string') {
    if (data.type === 'stored') return { type: 'stored', photoId: data.id }
    if (data.type === 'demo') {
      const fileName = encodeURIComponent(data.id)
      return { type: 'demo', url: `/demo-profiles/${fileName}.svg` }
    }
  }
  throw new Error('Unexpected profiles response')
}

function parseProfile(data: unknown): Profile {
  if (
    !isRecord(data) ||
    typeof data.id !== 'string' ||
    typeof data.isDemo !== 'boolean' ||
    typeof data.firstName !== 'string' ||
    typeof data.age !== 'number' ||
    !isRecord(data.location) ||
    typeof data.location.name !== 'string' ||
    typeof data.location.region !== 'string' ||
    !Array.isArray(data.interests) ||
    !data.interests.every((interest) => typeof interest === 'string') ||
    !(typeof data.bio === 'string' || data.bio === null)
  ) {
    throw new Error('Unexpected profiles response')
  }
  const { id, isDemo, firstName, age, location, interests, bio } = data
  return {
    id,
    isDemo,
    name: firstName,
    age,
    // Some places have no region.
    location: [location.name, location.region].filter(Boolean).join(', '),
    interests,
    bio,
    photo: parsePhoto(data.photo),
  }
}

function parseProfiles(data: unknown): Profile[] {
  if (isRecord(data) && Array.isArray(data.profiles)) {
    return data.profiles.map(parseProfile)
  }
  throw new Error('Unexpected profiles response')
}

/** Other users with a completed profile, and demo profiles. */
export const fetchProfiles = (signal: AbortSignal): Promise<Profile[]> =>
  apiRequest('/profiles', { signal, parse: parseProfiles })
