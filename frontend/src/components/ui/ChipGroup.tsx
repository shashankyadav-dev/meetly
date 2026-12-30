import { Chip } from './Chip'
import { FieldGroup } from './FieldGroup'

export interface ChipGroupProps {
  label: string
  hint?: string
  error?: string
  options: string[]
  value: string[]
  onChange: (value: string[]) => void
  /** Once reached, unselected options are disabled. */
  max?: number
  disabled?: boolean
  className?: string
}

/** Choose several options. */
export function ChipGroup({
  options,
  value,
  onChange,
  max = Infinity,
  disabled = false,
  ...groupProps
}: ChipGroupProps) {
  const toggle = (option: string) =>
    onChange(
      value.includes(option)
        ? value.filter((item) => item !== option)
        : [...value, option],
    )

  return (
    <FieldGroup {...groupProps}>
      <div className="flex flex-wrap gap-2 py-1">
        {options.map((option) => {
          const selected = value.includes(option)
          return (
            <Chip
              key={option}
              selected={selected}
              disabled={disabled || (!selected && value.length >= max)}
              onClick={() => toggle(option)}
            >
              {option}
            </Chip>
          )
        })}
      </div>
    </FieldGroup>
  )
}
