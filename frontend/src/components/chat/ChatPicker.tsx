import type { ReactNode, SubmitEvent } from 'react'
import { Button, Card } from '../ui'

interface ChatPickerProps {
  /** Any picker, such as DateOfBirthPicker. */
  children: ReactNode
  confirmLabel?: string
  canConfirm: boolean
  /** While the answer is being saved. */
  busy?: boolean
  onConfirm: () => void
  /** Shows a Skip button. Leave out when an answer is required. */
  onSkip?: () => void
}

/** Holds a picker inside the conversation until the answer is confirmed. */
export function ChatPicker({
  children,
  confirmLabel = 'Continue',
  canConfirm,
  busy = false,
  onConfirm,
  onSkip,
}: ChatPickerProps) {
  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (canConfirm && !busy) onConfirm()
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 sm:pl-11">
      <Card className="max-w-dialog">
        {children}
        <div className="mt-4 flex justify-end gap-2">
          {onSkip && (
            <Button variant="ghost" disabled={busy} onClick={onSkip}>
              Skip
            </Button>
          )}
          <Button type="submit" disabled={!canConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </Card>
    </form>
  )
}
