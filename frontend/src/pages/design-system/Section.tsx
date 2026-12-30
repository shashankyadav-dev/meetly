import { useId, type ReactNode } from 'react'

interface SectionProps {
  title: string
  description: string
  children: ReactNode
}

export function Section({ title, description, children }: SectionProps) {
  const titleId = useId()

  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} className="text-title font-semibold">
        {title}
      </h2>
      <p className="mt-1 mb-5 text-sm text-ink-secondary">{description}</p>
      {children}
    </section>
  )
}
