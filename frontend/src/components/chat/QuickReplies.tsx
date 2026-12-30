import { cn } from '../../lib/cn'
import { Button } from '../ui'

interface QuickRepliesProps {
  options: string[]
  onSelect: (option: string) => void
  disabled?: boolean
  className?: string
}

/** Answers sent with one tap. */
export function QuickReplies({
  options,
  onSelect,
  disabled = false,
  className,
}: QuickRepliesProps) {
  return (
    <div
      role="group"
      aria-label="Suggested answers"
      className={cn('flex flex-wrap gap-2', className)}
    >
      {options.map((option) => (
        <Button
          key={option}
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => onSelect(option)}
        >
          {option}
        </Button>
      ))}
    </div>
  )
}
