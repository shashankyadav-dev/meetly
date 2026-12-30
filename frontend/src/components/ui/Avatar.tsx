import { useState } from 'react'
import { cn } from '../../lib/cn'

const sizes = {
  sm: 'size-8 text-caption',
  md: 'size-10 text-sm',
  lg: 'size-14 text-lg',
}

export interface AvatarProps {
  name: string
  src?: string
  size?: keyof typeof sizes
  className?: string
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/)
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words
  // Array.from keeps characters outside the basic plane intact.
  return ends.map((word) => Array.from(word ?? '')[0] ?? '').join('').toUpperCase()
}

/** Shows initials until the image loads, and keeps them if it fails. */
export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string>()

  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        'relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft font-medium text-accent-strong select-none',
        sizes[size],
        className,
      )}
    >
      {getInitials(name)}
      {src && src !== failedSrc && (
        <img
          src={src}
          alt=""
          onError={() => setFailedSrc(src)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  )
}
