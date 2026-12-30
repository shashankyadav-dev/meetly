import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  completeProfile,
  fetchProfileStatus,
  type ProfileStatus,
} from '../api/profile'
import { ProfileContext, type ProfileState } from './ProfileContext'

/** Knows how far the profile of the signed-in user is. The backend decides. */
export function ProfileProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ProfileState>({ status: 'loading' })
  const latestRequest = useRef<AbortController>(null)

  const refresh = useCallback(async () => {
    latestRequest.current?.abort()
    const { signal } = (latestRequest.current = new AbortController())
    let profile: ProfileStatus | null = null

    try {
      profile = await fetchProfileStatus(signal)
      if (profile.isComplete && !profile.isCompleted) {
        profile = await completeProfile(signal)
      }
      if (!signal.aborted) setState({ status: 'ready', profile })
    } catch (error) {
      if (!signal.aborted) {
        console.error('Could not check the profile', error)
        const known = profile
        setState((previous) => ({
          status: 'error',
          profile:
            known ?? (previous.status === 'loading' ? null : previous.profile),
        }))
      }
    }
    return profile
  }, [])

  useEffect(() => {
    void refresh()
    return () => latestRequest.current?.abort()
  }, [refresh])

  const value = useMemo(() => ({ state, refresh }), [state, refresh])

  return <ProfileContext value={value}>{children}</ProfileContext>
}
