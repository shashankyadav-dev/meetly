import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'
import { Field, type FieldProps } from './Field'

export type TextareaProps = FieldProps & ComponentProps<'textarea'>

/** className applies to the wrapper, for layout. */
export function Textarea({
  id,
  label,
  hint,
  error,
  loading,
  className,
  ...props
}: TextareaProps) {
  return (
    <Field
      id={id}
      label={label}
      hint={hint}
      error={error}
      loading={loading}
      required={props.required}
      className={className}
    >
      {(control) => (
        <textarea
          {...props}
          {...control}
          className={cn(control.className, 'min-h-28 resize-y px-3.5 py-2.5')}
        />
      )}
    </Field>
  )
}
