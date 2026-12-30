import { createContext, useContext } from 'react'
import type { ProfileStatus } from '../api/profile'

export type ProfileState =
  | { status: 'loading' }
  /** `profile` is the last known one, if there is any. */
  | { status: 'error'; profile: ProfileStatus | null }
  | { status: 'ready'; profile: ProfileStatus }

export interface ProfileContextValue {
  state: ProfileState
  /**
   * Asks the backend again, and completes the profile once nothing is missing.
   * Returns null if even the current status could not be loaded.
   */
  refresh: () => Promise<ProfileStatus | null>
}

export const ProfileContext = createContext<ProfileContextValue | null>(null)

export function useProfileStatus(): ProfileContextValue {
  const value = useContext(ProfileContext)
  if (!value) throw new Error('useProfileStatus needs a ProfileProvider')
  return value
}
