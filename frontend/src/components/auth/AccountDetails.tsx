import { useAccount } from '../../hooks/useAccount'
import { Button } from '../ui'

/** Loads the account whenever it is mounted, so it shows current data. */
export function AccountDetails() {
  const { state, reload } = useAccount()

  if (state.status === 'loading') return <p role="status">Loading account…</p>
  if (state.status === 'error') {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3">
        <p>Couldn’t load your account.</p>
        <Button variant="secondary" size="sm" onClick={reload}>
          Try again
        </Button>
      </div>
    )
  }
  return (
    <p className="text-ink-secondary">
      Signed in as{' '}
      <span className="font-medium wrap-anywhere text-ink">
        {state.account.email ?? 'a user without an email'}
      </span>
    </p>
  )
}
