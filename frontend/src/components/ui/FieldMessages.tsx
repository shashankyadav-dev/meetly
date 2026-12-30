import { AlertIcon } from './icons'

interface FieldMessagesProps {
  hint: string | undefined
  hintId: string
  error: string | undefined
  errorId: string
}

/** Hint and error text below a field. */
export function FieldMessages({
  hint,
  hintId,
  error,
  errorId,
}: FieldMessagesProps) {
  return (
    <>
      {hint && (
        <p id={hintId} className="text-caption text-ink-secondary">
          {hint}
        </p>
      )}
      {/* Always mounted so screen readers announce errors as they appear. */}
      <div aria-live="polite">
        {error && (
          <p id={errorId} className="flex gap-1.5 text-caption text-danger">
            <AlertIcon />
            <span className="min-w-0 wrap-anywhere">{error}</span>
          </p>
        )}
      </div>
    </>
  )
}
