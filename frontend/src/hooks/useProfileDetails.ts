import { useEffect, useState } from 'react'
import {
  fetchProfileDetails,
  type ProfileDetails,
} from '../api/profileDetails'

type ProfileDetailsState =
  | { status: 'loading' }
  | { status: 'ready'; details: ProfileDetails }
  | { status: 'error' }

export function useProfileDetails() {
  const [state, setState] = useState<ProfileDetailsState>({ status: 'loading' })
  const [loadCount, setLoadCount] = useState(0)

  useEffect(() => {
    const request = new AbortController()

    const load = async () => {
      try {
        const details = await fetchProfileDetails(request.signal)
        if (!request.signal.aborted) setState({ status: 'ready', details })
      } catch (error) {
        if (request.signal.aborted) return
        console.error('Could not load the profile details', error)
        setState({ status: 'error' })
      }
    }
    void load()

    return () => request.abort()
  }, [loadCount])

  const reload = () => {
    setState({ status: 'loading' })
    setLoadCount((count) => count + 1)
  }

  return { state, reload }
}
