import { Button } from '../ui'
import { AlertIcon } from '../ui/icons'

interface ReplyProblemNoticeProps {
  message: string
  /** Time until Priya can be asked again. */
  secondsLeft: number
  /** Left out if sending the same again cannot help. */
  onRetry?: () => void
}

/** 0:42, 14:05, or 8 h 13 min when seconds do not matter. */
function formatWait(seconds: number): string {
  if (seconds >= 3600) {
    const minutes = Math.ceil(seconds / 60)
    return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
  }
  const rest = String(seconds % 60).padStart(2, '0')
  return `${Math.floor(seconds / 60)}:${rest}`
}

/** Why there is no reply, below the conversation. Not a message from Priya. */
export function ReplyProblemNotice({
  message,
  secondsLeft,
  onRetry,
}: ReplyProblemNoticeProps) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm text-danger">
      <p className="flex items-start gap-1.5 [&_svg]:mt-0.5 [&_svg]:shrink-0">
        <AlertIcon />
        <span>
          {message}
          {secondsLeft > 0 && (
            <>
              {' You can write again in '}
              {/* Screen readers would otherwise read out every second. */}
              <span
                role="timer"
                aria-live="off"
                className="whitespace-nowrap tabular-nums"
              >
                {formatWait(secondsLeft)}
              </span>
              .
            </>
          )}
        </span>
      </p>
      {onRetry && secondsLeft === 0 && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}
