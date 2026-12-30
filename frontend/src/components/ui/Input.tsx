import type { ComponentProps } from 'react'
import { cn } from '../../lib/cn'
import { Field, type FieldProps } from './Field'

export type InputProps = FieldProps & ComponentProps<'input'>

/** className applies to the wrapper, for layout. */
export function Input({
  id,
  label,
  hint,
  error,
  loading,
  className,
  ...props
}: InputProps) {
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
        <input
          {...props}
          {...control}
          className={cn(control.className, 'h-control px-3.5')}
        />
      )}
    </Field>
  )
}
