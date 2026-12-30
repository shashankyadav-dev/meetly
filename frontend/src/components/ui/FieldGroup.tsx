import { useId, type ReactNode, type Ref } from 'react'
import { cn } from '../../lib/cn'
import { FieldMessages } from './FieldMessages'

interface FieldGroupProps {
  label: string
  hint?: string
  error?: string
  className?: string
  /** The group can receive focus when a control inside it disappears. */
  ref?: Ref<HTMLDivElement>
  children: ReactNode
}

/** Like Field, for one question answered with several controls. */
export function FieldGroup({
  label,
  hint,
  error,
  className,
  ref,
  children,
}: FieldGroupProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`

  return (
    <div
      ref={ref}
      role="group"
      tabIndex={-1}
      aria-labelledby={id}
      aria-describedby={cn(error && errorId, hint && hintId) || undefined}
      className={cn('flex w-full min-w-0 flex-col gap-1.5', className)}
    >
      <p id={id} className="text-sm font-medium">
        {label}
      </p>
      {children}
      <FieldMessages
        hint={hint}
        hintId={hintId}
        error={error}
        errorId={errorId}
      />
    </div>
  )
}
