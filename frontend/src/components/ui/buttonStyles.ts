import { cn } from '../../lib/cn'

// not-disabled: rather than enabled:, which never matches links.
const variants = {
  primary:
    'bg-accent-strong text-surface shadow-sm not-disabled:hover:bg-accent-hover not-disabled:active:bg-accent-hover',
  secondary:
    'border border-line bg-surface text-ink shadow-sm not-disabled:hover:border-taupe not-disabled:active:bg-canvas',
  ghost: 'text-ink not-disabled:hover:bg-line/60 not-disabled:active:bg-line',
  // For an outlined icon on a photo.
  overlay:
    'text-surface not-disabled:hover:scale-110 not-disabled:active:scale-95',
  danger:
    'bg-danger text-surface shadow-sm not-disabled:hover:bg-danger-hover not-disabled:active:bg-danger-hover',
}

const sizes = {
  // Compact with a mouse, full touch target on touch screens.
  sm: 'h-control-sm px-3 pointer-coarse:h-control',
  md: 'h-control px-5',
  // Square, for a lone icon. Always pass aria-label.
  icon: 'size-control shrink-0',
  'icon-lg': 'size-14 shrink-0 short:size-control [&_svg]:size-7',
}

export interface ButtonStyleProps {
  variant?: keyof typeof variants
  size?: keyof typeof sizes
}

/** Shared by Button and ButtonLink so they always look the same. */
export function buttonStyles({
  variant = 'primary',
  size = 'md',
}: ButtonStyleProps): string {
  return cn(
    'relative inline-flex cursor-pointer items-center justify-center rounded-sm text-sm font-medium whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-progress',
    variants[variant],
    sizes[size],
  )
}
