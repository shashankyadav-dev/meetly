import { useEffect, useState } from 'react'
import { fetchProfiles, type Profile } from '../api/profiles'

type ProfilesStatus = 'loading' | 'ready' | 'error'

/** Profiles still to be decided on. Decisions are not saved anywhere yet. */
export function useProfiles() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [status, setStatus] = useState<ProfilesStatus>('loading')
  const [loadCount, setLoadCount] = useState(0)

  useEffect(() => {
    const request = new AbortController()

    const load = async () => {
      try {
        const loaded = await fetchProfiles(request.signal)
        if (request.signal.aborted) return
        setProfiles(loaded)
        setStatus('ready')
      } catch (error) {
        if (request.signal.aborted) return
        console.error('Could not load profiles', error)
        setStatus('error')
      }
    }
    void load()

    return () => request.abort()
  }, [loadCount])

  const reload = () => {
    setStatus('loading')
    setLoadCount((count) => count + 1)
  }

  const dismiss = (id: string) =>
    setProfiles((current) => current.filter((profile) => profile.id !== id))

  return { profiles, status, reload, dismiss }
}
