import { Navigate, Outlet } from 'react-router'
import { Button, Spinner } from '../components/ui'
import { useProfileStatus } from './ProfileContext'

const ONBOARDING_PAGE = '/chat'

/** Shows nested routes to users with a completed profile. Others go to Priya. */
export function RequireCompletedProfile() {
  const { state, refresh } = useProfileStatus()

  // The last known status stays valid while a later check fails.
  if (state.status !== 'loading' && state.profile) {
    return state.profile.isCompleted ? (
      <Outlet />
    ) : (
      <Navigate to={ONBOARDING_PAGE} replace />
    )
  }
  return (
    <main className="grid min-h-dvh place-items-center px-gutter text-center">
      {state.status === 'loading' ? (
        <div role="status" className="text-accent-strong">
          <Spinner />
          <span className="sr-only">Loading your profile…</span>
        </div>
      ) : (
        <div role="alert" className="flex flex-col items-center gap-5">
          <p>Couldn’t load your profile. Check your connection.</p>
          <Button onClick={() => void refresh()}>Try again</Button>
        </div>
      )}
    </main>
  )
}
