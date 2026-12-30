import { useAuth } from '../auth/AuthContext'
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton'

/**
 * App entry screen. Phones: brand centred, sign-in at the bottom in thumb
 * reach. Larger screens: brand and sign-in form one centred group.
 */
export function LandingPage() {
  const { state } = useAuth()
  const sessionEnded = state.status === 'signed-out' && state.reason === 'ended'

  return (
    <main className="flex min-h-dvh flex-col px-gutter pt-safe-top pb-safe-bottom text-center sm:items-center sm:justify-center">
      <div className="flex flex-1 flex-col items-center justify-center py-6 sm:flex-none sm:py-2">
        <img src="/favicon.svg" alt="" className="size-16" />
        <h1 className="mt-5 text-display font-semibold">Meetly</h1>
        <p className="mt-2 text-balance text-ink-secondary">
          AI-powered personalized dating app
        </p>
      </div>
      <div className="flex flex-col gap-4 py-6 sm:w-80">
        {sessionEnded && (
          <p role="status" className="text-sm text-ink-secondary">
            Your session has ended. Sign in to continue.
          </p>
        )}
        <GoogleSignInButton />
      </div>
    </main>
  )
}
