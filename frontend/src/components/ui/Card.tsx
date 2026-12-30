import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'

export interface CardProps extends ComponentProps<'div'> {
  /** Adds hover feedback. The card must contain the link or button to activate. */
  interactive?: boolean
}

export function Card({ interactive = false, className, ...props }: CardProps) {
  return (
    <div
      {...props}
      className={cn(
        'min-w-0 rounded-lg border border-line bg-surface p-5 shadow-sm sm:p-6',
        interactive &&
          'relative transition hover:border-taupe hover:shadow-md',
        className,
      )}
    />
  )
}
