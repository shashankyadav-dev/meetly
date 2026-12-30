import { useEffect, useState } from 'react'
import { fetchAccount, type Account } from '../api/account'

type AccountState =
  | { status: 'loading' }
  | { status: 'ready'; account: Account }
  | { status: 'error' }

export function useAccount() {
  const [state, setState] = useState<AccountState>({ status: 'loading' })
  const [loadCount, setLoadCount] = useState(0)

  useEffect(() => {
    const request = new AbortController()

    const load = async () => {
      try {
        const account = await fetchAccount(request.signal)
        if (!request.signal.aborted) setState({ status: 'ready', account })
      } catch (error) {
        if (request.signal.aborted) return
        console.error('Could not load the account', error)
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
