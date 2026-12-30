import { useId, type ReactNode } from 'react'
import { cn } from '../../lib/cn'
import { FieldMessages } from './FieldMessages'
import { controlStyles } from './fieldStyles'
import { Spinner } from './Spinner'

/** Props shared by every labelled form control. */
export interface FieldProps {
  label: string
  hint?: string
  error?: string
  loading?: boolean
}

interface ControlProps {
  id: string
  className: string
  'aria-invalid': true | undefined
  'aria-busy': true | undefined
  'aria-describedby': string | undefined
}

interface FieldLayoutProps extends FieldProps {
  id: string | undefined
  required: boolean | undefined
  className: string | undefined
  children: (controlProps: ControlProps) => ReactNode
}

/** Renders label, hint and error, and wires them to the control. */
export function Field({
  id,
  label,
  hint,
  error,
  loading,
  required,
  className,
  children,
}: FieldLayoutProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const hintId = `${controlId}-hint`
  const errorId = `${controlId}-error`

  return (
    <div className={cn('flex w-full min-w-0 flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between gap-2 text-sm">
        <label htmlFor={controlId} className="font-medium">
          {label}
          {required && (
            <span aria-hidden="true" className="text-danger">
              {' '}
              *
            </span>
          )}
        </label>
        {loading && (
          <span className="text-accent-strong">
            <Spinner />
          </span>
        )}
      </div>

      {children({
        id: controlId,
        'aria-invalid': error ? true : undefined,
        'aria-busy': loading ? true : undefined,
        'aria-describedby':
          cn(error && errorId, hint && hintId) || undefined,
        className: controlStyles(Boolean(error)),
      })}

      <FieldMessages
        hint={hint}
        hintId={hintId}
        error={error}
        errorId={errorId}
      />
    </div>
  )
}
