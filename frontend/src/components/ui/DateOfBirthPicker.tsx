import { useState } from 'react'
import { cn } from '../../lib/cn'
import {
  getAge,
  getDaysInMonth,
  toIsoDate,
  type DateParts,
} from '../../lib/dateOfBirth'
import { FieldGroup } from './FieldGroup'
import { controlStyles } from './fieldStyles'
import { ChevronDownIcon } from './icons'

const OLDEST_AGE = 100
// A leap year, so 29 February stays available until a year is chosen.
const FALLBACK_YEAR = 2000

const months = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: new Intl.DateTimeFormat('en', {
    month: 'long',
    timeZone: 'UTC',
  }).format(Date.UTC(FALLBACK_YEAR, index)),
}))

const toOptions = (values: number[]) =>
  values.map((value) => ({ value, label: String(value) }))

interface PartSelectProps {
  label: string
  autoComplete: string
  options: { value: number; label: string }[]
  value: number | undefined
  onChange: (value: number | undefined) => void
  invalid: boolean
  disabled: boolean
}

function PartSelect({
  label,
  options,
  value,
  onChange,
  invalid,
  ...props
}: PartSelectProps) {
  return (
    <span className="relative min-w-0">
      <select
        {...props}
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={value ?? ''}
        onChange={({ target }) =>
          onChange(target.value ? Number(target.value) : undefined)
        }
        className={cn(
          controlStyles(invalid),
          'h-control cursor-pointer appearance-none truncate pr-7 pl-3',
          value === undefined && 'text-ink-secondary',
        )}
      >
        <option value="">{label}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <span className="pointer-events-none absolute inset-y-0 right-2 grid place-items-center text-ink-secondary">
        <ChevronDownIcon />
      </span>
    </span>
  )
}

export interface DateOfBirthPickerProps {
  label?: string
  hint?: string
  error?: string
  minAge?: number
  disabled?: boolean
  className?: string
  /** Receives YYYY-MM-DD, or null while incomplete or below minAge. */
  onChange: (date: string | null) => void
}

/**
 * Separate day, month and year, because a calendar is slow for distant dates.
 * Native selects give phones their own wheel picker.
 */
export function DateOfBirthPicker({
  label = 'Date of birth',
  hint,
  error,
  minAge = 18,
  disabled = false,
  className,
  onChange,
}: DateOfBirthPickerProps) {
  const [parts, setParts] = useState<Partial<DateParts>>({})
  const [today] = useState(() => new Date())

  const toCompleteDate = ({ year, month, day }: Partial<DateParts>) =>
    year && month && day ? { year, month, day } : null

  const isTooYoung = (date: DateParts | null) =>
    date !== null && getAge(date, today) < minAge

  const update = (change: Partial<DateParts>) => {
    const next = { ...parts, ...change }
    const lastDay = getDaysInMonth(next.year ?? FALLBACK_YEAR, next.month ?? 1)
    // Clear an impossible day (31 April) rather than silently changing it.
    if (next.day && next.day > lastDay) next.day = undefined
    setParts(next)

    const date = toCompleteDate(next)
    onChange(date && !isTooYoung(date) ? toIsoDate(date) : null)
  }

  const shownError =
    error ??
    (isTooYoung(toCompleteDate(parts))
      ? `You must be at least ${minAge} to use Meetly.`
      : undefined)
  const dayCount = getDaysInMonth(
    parts.year ?? FALLBACK_YEAR,
    parts.month ?? 1,
  )
  const shared = { invalid: Boolean(shownError), disabled }

  return (
    <FieldGroup
      label={label}
      hint={hint}
      error={shownError}
      className={className}
    >
      {/* Sized by its container: the year wraps below where "September" would
          be cut off, such as in a chat card on a small phone. */}
      <div className="@container">
        <div className="grid grid-cols-[2fr_3fr] gap-2 *:last:col-span-2 @min-[21.5rem]:grid-cols-[4fr_6fr_5fr] @min-[21.5rem]:*:last:col-span-1">
          <PartSelect
            {...shared}
            label="Day"
            autoComplete="bday-day"
            options={toOptions(
              Array.from({ length: dayCount }, (_, index) => index + 1),
            )}
            value={parts.day}
            onChange={(day) => update({ day })}
          />
          <PartSelect
            {...shared}
            label="Month"
            autoComplete="bday-month"
            options={months}
            value={parts.month}
            onChange={(month) => update({ month })}
          />
          <PartSelect
            {...shared}
            label="Year"
            autoComplete="bday-year"
            options={toOptions(
              Array.from(
                { length: OLDEST_AGE + 1 },
                (_, index) => today.getFullYear() - index,
              ),
            )}
            value={parts.year}
            onChange={(year) => update({ year })}
          />
        </div>
      </div>
    </FieldGroup>
  )
}
