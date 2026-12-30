import { Section } from './Section'

const colorGroups = [
  {
    title: 'Brand palette',
    tokens: ['canvas', 'surface', 'ink', 'accent', 'taupe', 'line', 'success'],
  },
  {
    title: 'Derived, for text, fills and states',
    tokens: [
      'ink-secondary',
      'accent-strong',
      'accent-hover',
      'accent-soft',
      'success-strong',
      'success-soft',
      'danger',
      'danger-hover',
      'danger-soft',
      'line-control',
    ],
  },
]

const typeStyles = [
  { name: 'display', className: 'text-display font-semibold' },
  { name: 'title', className: 'text-title font-semibold' },
  { name: 'lg', className: 'text-lg font-medium' },
  { name: 'base', className: 'text-base' },
  { name: 'sm', className: 'text-sm' },
  { name: 'caption', className: 'text-caption text-ink-secondary' },
]

const spacingSteps = [1, 2, 3, 4, 6, 8, 12]
const controlSizes = ['control-sm', 'control']
const radii = ['sm', 'md', 'lg']
const shadows = ['sm', 'md', 'lg']

export function Foundations() {
  return (
    <>
      <Section title="Colour" description="Warm neutrals with a single accent.">
        <div className="space-y-6">
          {colorGroups.map(({ title, tokens }) => (
            <div key={title}>
              <h3 className="mb-3 text-sm font-medium">{title}</h3>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {tokens.map((token) => (
                  <li key={token} className="min-w-0 text-caption">
                    <div
                      className="mb-1.5 h-16 rounded-md border border-line"
                      style={{ background: `var(--color-${token})` }}
                    />
                    {token}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Typography" description="Inter. Headings scale with the screen.">
        <ul className="space-y-4">
          {typeStyles.map(({ name, className }) => (
            <li key={name}>
              <p className="text-caption text-ink-secondary">{name}</p>
              <p className={className}>Make time for people</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Spacing and sizing"
        description="4px base unit. Controls are 44px tall on touch screens."
      >
        <ul className="space-y-2">
          {spacingSteps.map((step) => (
            <li key={step} className="flex items-center gap-3 text-caption">
              <span className="w-20">{`${step} · ${step * 4}px`}</span>
              <span
                className="h-3 rounded-full bg-accent"
                style={{ width: `calc(var(--spacing) * ${step})` }}
              />
            </li>
          ))}
          {controlSizes.map((size) => (
            <li key={size} className="flex items-center gap-3 text-caption">
              <span className="w-20">{size}</span>
              <span
                className="w-24 rounded-sm border border-line bg-surface"
                style={{ height: `var(--spacing-${size})` }}
              />
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Radii and shadows" description="Soft corners, quiet depth.">
        <ul className="grid grid-cols-3 gap-3 text-caption sm:gap-5">
          {radii.map((radius) => (
            <li key={radius}>
              <div
                className="mb-1.5 h-20 border border-line bg-surface"
                style={{ borderRadius: `var(--radius-${radius})` }}
              />
              radius-{radius}
            </li>
          ))}
          {shadows.map((shadow) => (
            <li key={shadow}>
              <div
                className="mb-1.5 h-20 rounded-md bg-surface"
                style={{ boxShadow: `var(--shadow-${shadow})` }}
              />
              shadow-{shadow}
            </li>
          ))}
        </ul>
      </Section>
    </>
  )
}
