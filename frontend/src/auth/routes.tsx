import { Navigate, Outlet, useLocation } from 'react-router'
import { Spinner } from '../components/ui/Spinner'
import { useAuth } from './AuthContext'

const NEW_USER_PAGE = '/chat'
const RETURNING_USER_PAGE = '/home'

const RestoringSession = () => (
  <main
    role="status"
    className="grid min-h-dvh place-items-center text-accent-strong"
  >
    <Spinner />
    <span className="sr-only">Loading…</span>
  </main>
)

/** Shows nested routes to signed-in users and sends everyone else to the landing page. */
export function RequireSignIn() {
  const { state } = useAuth()
  const { pathname } = useLocation()

  if (state.status === 'loading') return <RestoringSession />
  // Another account starts afresh, so it never sees the profile status or chat
  // of the previous one.
  if (state.status === 'signed-in') return <Outlet key={state.userId} />
  // After signing out on purpose, the next sign-in starts afresh.
  const from = state.reason === 'left' ? undefined : pathname
  return <Navigate to="/" replace state={{ from }} />
}

/** For the landing page: signed-in users continue into the app. */
export function RequireSignedOut() {
  const { state } = useAuth()
  const { state: navigation } = useLocation() as { state: unknown }

  if (state.status === 'loading') return <RestoringSession />
  if (state.status === 'signed-out') return <Outlet />
  const destination = state.isNewUser
    ? NEW_USER_PAGE
    : getReturnPath(navigation)
  return <Navigate to={destination} replace />
}

/** The page that asked for sign-in, passed along by RequireSignIn. */
function getReturnPath(navigation: unknown): string {
  return typeof navigation === 'object' &&
    navigation !== null &&
    'from' in navigation &&
    typeof navigation.from === 'string'
    ? navigation.from
    : RETURNING_USER_PAGE
}
