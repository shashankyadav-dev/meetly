import { Suspense } from 'react'
import { Link, Outlet } from 'react-router'

/** Header and page container for every route nested inside it. */
export function AppLayout() {
  return (
    <div className="flex min-h-dvh flex-col pb-safe-bottom">
      <header className="border-b border-line bg-surface pt-safe-top">
        <div className="mx-auto flex max-w-page px-gutter py-2">
          <Link
            to="/"
            className="flex h-control items-center rounded-sm text-lg font-semibold text-accent-strong"
          >
            Meetly
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-page flex-1 px-gutter py-section">
        <Suspense fallback={<p role="status">Loading…</p>}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
