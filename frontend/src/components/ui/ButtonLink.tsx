import type { ComponentProps } from 'react'
import { Link } from 'react-router'
import { cn } from '../../lib/cn'
import { buttonStyles, type ButtonStyleProps } from './buttonStyles'

export interface ButtonLinkProps
  extends ComponentProps<typeof Link>, ButtonStyleProps {}

/** Looks like a Button but navigates. For actions, use Button. */
export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: ButtonLinkProps) {
  return (
    <Link {...props} className={cn(buttonStyles({ variant, size }), className)} />
  )
}
