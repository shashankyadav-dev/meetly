import {
  useEffect,
  useId,
  useRef,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react'
import { Button } from './Button'
import { CloseIcon } from './icons'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** Actions, primary last. Stacked on phones with the primary on top. */
  footer?: ReactNode
}

/**
 * Bottom sheet on phones, centred dialog from the sm breakpoint.
 * The native dialog supplies the focus trap, Escape and focus restoration.
 */
export function Modal({ open, onClose, title, children, footer }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const pressStartedOnBackdrop = useRef(false)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    // File inputs inside the modal also emit a bubbling cancel event.
    if (event.target !== event.currentTarget) return
    event.preventDefault()
    onClose()
  }

  // Content fills the dialog, so only backdrop events target the dialog itself.
  // Checking the press too ignores text selections that end on the backdrop.
  const handleClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (pressStartedOnBackdrop.current && event.target === event.currentTarget) {
      onClose()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={() => {
        // The browser can close the dialog itself; keep the parent in sync.
        if (open) onClose()
      }}
      onPointerDown={(event) => {
        pressStartedOnBackdrop.current = event.target === event.currentTarget
      }}
      onClick={handleClick}
      className="mx-auto mt-auto mb-0 w-full max-w-none rounded-t-lg bg-surface text-ink shadow-lg transition backdrop:bg-ink/40 backdrop:transition sm:my-auto sm:max-w-dialog sm:rounded-lg starting:open:translate-y-4 starting:open:opacity-0 starting:open:backdrop:opacity-0"
    >
      {open && (
        <div className="flex max-h-[85dvh] flex-col pb-safe-bottom sm:pb-0">
          <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
            <h2 id={titleId} className="min-w-0 pt-2 text-lg font-semibold wrap-break-word">
              {title}
            </h2>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close"
              onClick={onClose}
              className="-mr-2"
            >
              <CloseIcon />
            </Button>
          </div>
          <div className="min-h-0 overflow-y-auto px-5 py-4 sm:px-6">
            {children}
          </div>
          {footer && (
            <div className="flex flex-col-reverse gap-2 px-5 pt-2 pb-5 sm:flex-row sm:justify-end sm:px-6 sm:pb-6">
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  )
}
