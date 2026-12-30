import { useRef } from 'react'
import { AccountDetails } from '../components/auth/AccountDetails'
import { ErrorAlert } from '../components/auth/ErrorAlert'
import { OwnProfile } from '../components/profiles/OwnProfile'
import { Button, ButtonLink, Card, Spinner } from '../components/ui'
import { BackIcon } from '../components/ui/icons'
import { useProfileDetails } from '../hooks/useProfileDetails'
import { useSignOut } from '../hooks/useSignOut'

/** The user's own answers from the onboarding, and their account. */
export function ProfilePage() {
  const { state, reload } = useProfileDetails()
  const { isSigningOut, failure, signOut } = useSignOut()
  const mainRef = useRef<HTMLElement>(null)

  const handleReload = () => {
    reload()
    // The pressed button disappears, so keep focus on the page.
    mainRef.current?.focus({ preventScroll: true })
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-line bg-surface px-gutter pt-safe-top">
        <div className="mx-auto flex max-w-chat items-center gap-1 py-2">
          <ButtonLink
            to="/home"
            variant="ghost"
            size="icon"
            aria-label="Back to home"
            className="-ml-3"
          >
            <BackIcon />
          </ButtonLink>
          <h1 className="text-lg font-semibold">Your profile</h1>
        </div>
      </header>

      <main
        ref={mainRef}
        tabIndex={-1}
        className="flex-1 px-gutter pb-safe-bottom outline-none"
      >
        <div className="mx-auto flex max-w-chat flex-col gap-4 py-6">
          {state.status === 'loading' && (
            <div
              role="status"
              className="grid place-items-center py-section text-accent-strong"
            >
              <Spinner />
              <span className="sr-only">Loading your details…</span>
            </div>
          )}
          {state.status === 'error' && (
            <div
              role="alert"
              className="flex flex-col items-center gap-5 py-section text-center"
            >
              <p>Couldn’t load your details. Check your connection.</p>
              <Button onClick={handleReload}>Try again</Button>
            </div>
          )}
          {state.status === 'ready' && <OwnProfile details={state.details} />}

          <Card role="region" aria-labelledby="account-title">
            <h2 id="account-title" className="mb-2 font-semibold">
              Account
            </h2>
            <AccountDetails />
            <Button
              variant="secondary"
              loading={isSigningOut}
              onClick={() => void signOut()}
              className="mt-4"
            >
              Sign out
            </Button>
            <div className="has-[p]:mt-4">
              <ErrorAlert message={failure} />
            </div>
          </Card>
        </div>
      </main>
    </div>
  )
}
