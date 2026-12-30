import { AlertIcon } from '../ui/icons'

/** A failed action. Always mounted so screen readers announce it. */
export function ErrorAlert({ message }: { message: string | undefined }) {
  return (
    <div role="alert">
      {message && (
        <p className="flex gap-2 rounded-sm border border-danger px-3.5 py-3 text-sm text-danger [&_svg]:mt-0.5">
          <AlertIcon />
          {message}
        </p>
      )}
    </div>
  )
}
