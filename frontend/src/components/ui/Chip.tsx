import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'
import { CheckIcon } from './icons'

export interface ChipProps extends Omit<
  ComponentProps<'button'>,
  'type' | 'aria-pressed'
> {
  selected?: boolean
}

/** Toggle button for filters and choices. */
export function Chip({
  selected = false,
  className,
  children,
  ...props
}: ChipProps) {
  return (
    <button
      {...props}
      type="button"
      aria-pressed={selected}
      className={cn(
        'inline-flex h-control-sm cursor-pointer items-center gap-1.5 rounded-sm border px-3.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:h-control',
        selected
          ? 'border-accent bg-accent-soft text-accent-strong enabled:hover:border-accent-strong'
          : 'border-line bg-surface text-ink enabled:hover:border-taupe',
        className,
      )}
    >
      {selected && <CheckIcon />}
      {children}
    </button>
  )
}
