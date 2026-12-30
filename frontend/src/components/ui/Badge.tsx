import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'

const tones = {
  neutral: 'bg-line/60 text-ink',
  accent: 'bg-accent-soft text-accent-strong',
  success: 'bg-success-soft text-success-strong',
  danger: 'bg-danger-soft text-danger',
}

export interface BadgeProps extends ComponentProps<'span'> {
  tone?: keyof typeof tones
}

/** Static status label. For something selectable, use Chip. */
export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      {...props}
      className={cn(
        'inline-flex items-center gap-1 rounded-sm px-2.5 py-0.5 text-caption font-medium',
        tones[tone],
        className,
      )}
    />
  )
}
