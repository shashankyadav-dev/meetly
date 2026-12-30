import { useEffect, useState } from 'react'
import { fetchPhoto } from '../api/photos'

type PhotoState =
  | { status: 'loading' }
  | { status: 'ready'; url: string }
  | { status: 'error' }

/**
 * Loads a stored photo. An image element cannot do that by itself, because the
 * API needs the user's token. Use the photo ID as `key` of the component.
 */
export function usePhoto(photoId: string) {
  const [state, setState] = useState<PhotoState>({ status: 'loading' })
  const [loadCount, setLoadCount] = useState(0)

  useEffect(() => {
    const request = new AbortController()
    let url: string | undefined

    const load = async () => {
      try {
        const photo = await fetchPhoto(photoId, request.signal)
        if (request.signal.aborted) return
        url = URL.createObjectURL(photo)
        setState({ status: 'ready', url })
      } catch (error) {
        if (request.signal.aborted) return
        console.error('Could not load a photo', error)
        setState({ status: 'error' })
      }
    }
    void load()

    return () => {
      request.abort()
      // The file stays in memory until released.
      if (url) URL.revokeObjectURL(url)
    }
  }, [photoId, loadCount])

  const reload = () => {
    setState({ status: 'loading' })
    setLoadCount((count) => count + 1)
  }

  /** For a file that arrived but cannot be displayed. */
  const reportBroken = () => setState({ status: 'error' })

  return { state, reload, reportBroken }
}
