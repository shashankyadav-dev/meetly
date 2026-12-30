import { useState } from 'react'
import type { Profile } from '../../api/profiles'
import { useSwipe, type SwipeDirection } from '../../hooks/useSwipe'
import { cn } from '../../lib/cn'
import { Badge, Button } from '../ui'
import { CloseIcon, FlagIcon, HeartIcon, PinIcon } from '../ui/icons'

const EXIT_DURATION_MS = 260
/** Drag distance at which the Like or Unlike label is fully visible. */
const LABEL_DISTANCE_PX = 100

interface ProfileCardProps {
  profile: Profile
  /** Called after the card has left the screen: right is like, left is unlike. */
  onDecide: (direction: SwipeDirection) => void
}

/** Swipe right to like or left to unlike, or use the buttons. */
export function ProfileCard({ profile, onDecide }: ProfileCardProps) {
  const [exit, setExit] = useState<SwipeDirection | null>(null)
  const [hasGreenFlag, setHasGreenFlag] = useState(false)

  const leave = (direction: SwipeDirection) => {
    if (exit) return
    setExit(direction)
    setTimeout(() => onDecide(direction), EXIT_DURATION_MS)
  }

  const { offset, isDragging, handlers } = useSwipe(leave)

  const position = exit
    ? { right: '110vw', left: '-110vw' }[exit]
    : `${offset}px`
  const lean = exit ? { right: 6, left: -6 }[exit] : offset / 40
  const labelOpacity = Math.min(Math.abs(offset) / LABEL_DISTANCE_PX, 1)

  return (
    <article
      {...handlers}
      aria-label={`${profile.name}, ${profile.age}`}
      className={cn(
        'flex size-full touch-pan-y flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-md select-none',
        isDragging ? 'cursor-grabbing' : 'transition-transform duration-260',
      )}
      style={{ transform: `translateX(${position}) rotate(${lean}deg)` }}
    >
      <div className="relative min-h-0 flex-1 bg-canvas">
        <img
          src={profile.photoUrl}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
        {offset !== 0 && (
          <span
            aria-hidden="true"
            className={cn(
              'absolute top-4 flex',
              offset > 0 ? 'left-4' : 'right-4',
            )}
            style={{ opacity: labelOpacity }}
          >
            <Badge className="bg-surface shadow-md">
              {offset > 0 ? <HeartIcon /> : <CloseIcon />}
              {offset > 0 ? 'Like' : 'Unlike'}
            </Badge>
          </span>
        )}

        <div className="absolute right-2 bottom-2 flex flex-col gap-1">
          <Button
            variant="overlay"
            size="icon-lg"
            aria-label={`Like ${profile.name}`}
            onClick={() => leave('right')}
          >
            <HeartIcon outlined />
          </Button>
          <Button
            variant="overlay"
            size="icon-lg"
            aria-label={`Green flag for ${profile.name}`}
            aria-pressed={hasGreenFlag}
            onClick={() => setHasGreenFlag(!hasGreenFlag)}
            className={cn(hasGreenFlag && '[&_svg]:fill-success-strong')}
          >
            <FlagIcon outlined />
          </Button>
          <Button
            variant="overlay"
            size="icon-lg"
            aria-label={`Unlike ${profile.name}`}
            onClick={() => leave('left')}
          >
            <CloseIcon outlined />
          </Button>
        </div>
      </div>

      <div className="px-5 py-4">
        <h2 className="text-title font-semibold">
          {profile.name}, {profile.age}
        </h2>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-secondary">
          <PinIcon />
          {profile.location}
        </p>
      </div>
    </article>
  )
}
