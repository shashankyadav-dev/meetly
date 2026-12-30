import type { ComponentProps, MouseEvent } from 'react'
import { cn } from '../../lib/cn'
import { buttonStyles, type ButtonStyleProps } from './buttonStyles'
import { Spinner } from './Spinner'

export interface ButtonProps
  extends ComponentProps<'button'>, ButtonStyleProps {
  loading?: boolean
}

export function Button({
  variant,
  size,
  loading = false,
  type = 'button',
  className,
  children,
  onClick,
  ...props
}: ButtonProps) {
  // While loading, block activation (including form submits) without the
  // disabled attribute, which would drop keyboard focus.
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      event.preventDefault()
      return
    }
    onClick?.(event)
  }

  return (
    <button
      {...props}
      type={type}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={handleClick}
      className={cn(buttonStyles({ variant, size }), className)}
    >
      {/* The label stays in place so the width and accessible name are stable. */}
      <span
        className={cn(
          'inline-flex items-center gap-2 transition-opacity',
          loading && 'opacity-0',
        )}
      >
        {children}
      </span>
      {loading && (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner />
        </span>
      )}
    </button>
  )
}
