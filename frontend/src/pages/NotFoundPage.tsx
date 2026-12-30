import { ButtonLink } from '../components/ui'

export function NotFoundPage() {
  return (
    <section>
      <h1 className="text-display font-semibold">Page not found</h1>
      <ButtonLink to="/" variant="secondary" className="mt-6">
        Back to home
      </ButtonLink>
    </section>
  )
}
