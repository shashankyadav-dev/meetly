import { useRef, useState } from 'react'
import type { Profile } from '../api/profiles'
import { ProfileCard } from '../components/profiles/ProfileCard'
import { Button, ButtonLink } from '../components/ui'
import { PersonIcon } from '../components/ui/icons'
import { useProfiles } from '../hooks/useProfiles'
import type { SwipeDirection } from '../hooks/useSwipe'

export function HomePage() {
  const { profiles, status, reload, dismiss } = useProfiles()
  const [announcement, setAnnouncement] = useState('')
  const mainRef = useRef<HTMLElement>(null)

  // Pressed controls disappear with their content, so keep focus on the page.
  const focusMain = () => mainRef.current?.focus({ preventScroll: true })

  const handleDecide = (profile: Profile, direction: SwipeDirection) => {
    dismiss(profile.id)
    setAnnouncement(
      direction === 'right'
        ? `You liked ${profile.name}.`
        : `You unliked ${profile.name}.`,
    )
    focusMain()
  }

  const handleReload = () => {
    reload()
    focusMain()
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-line bg-surface px-gutter pt-safe-top">
        <div className="mx-auto flex max-w-page items-center justify-between gap-3 py-2">
          <h1 className="text-lg font-semibold">Discover</h1>
          <div className="flex items-center gap-1">
            <ButtonLink to="/chat" variant="secondary" size="sm">
              Chat with Priya
            </ButtonLink>
            <ButtonLink
              to="/profile"
              variant="ghost"
              size="icon"
              aria-label="Your profile"
            >
              <PersonIcon />
            </ButtonLink>
          </div>
        </div>
      </header>

      <p role="status" className="sr-only">
        {announcement}
      </p>

      <main
        ref={mainRef}
        tabIndex={0}
        aria-label="Profiles"
        className="min-h-0 flex-1 snap-y snap-proximity scroll-py-4 overflow-x-hidden overflow-y-auto overscroll-contain px-gutter focus-visible:-outline-offset-2"
      >
        {status === 'ready' && profiles.length > 0 ? (
          // Slightly shorter than the screen, so the next profile peeks in.
          <ul className="mx-auto flex h-full max-w-dialog flex-col gap-4">
            {profiles.map((profile) => (
              <li
                key={profile.id}
                className="h-[calc(100%-3.5rem)] min-h-104 shrink-0 snap-start first:mt-4 short:min-h-64"
              >
                <ProfileCard
                  profile={profile}
                  onDecide={(direction) => handleDecide(profile, direction)}
                />
              </li>
            ))}
            {/* Browsers ignore an empty box when sizing the scroll area, hence
                the minimum height. */}
            <li aria-hidden="true" className="h-safe-bottom min-h-px shrink-0" />
          </ul>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-5 text-center">
            {status === 'loading' && <p role="status">Loading profiles…</p>}
            {status === 'error' && (
              <>
                <p>Couldn’t load profiles. Check your connection.</p>
                <Button onClick={handleReload}>Try again</Button>
              </>
            )}
            {status === 'ready' && (
              <>
                <div>
                  <h2 className="text-title font-semibold">
                    That’s everyone for now
                  </h2>
                  <p className="mt-1 text-ink-secondary">
                    You’ve seen all the profiles.
                  </p>
                </div>
                <Button variant="secondary" onClick={handleReload}>
                  See them again
                </Button>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
