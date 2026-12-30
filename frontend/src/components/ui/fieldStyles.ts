import { cn } from '../../lib/cn'

/** Shared look of text inputs and selects. Add height and padding. */
export function controlStyles(hasError: boolean): string {
  return cn(
    // text-base (16px) stops iOS Safari zooming in on focus.
    'w-full rounded-sm border bg-surface text-base transition placeholder:text-ink-secondary focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:bg-canvas disabled:opacity-60',
    hasError
      ? 'border-danger focus-visible:outline-danger'
      : 'border-line-control enabled:hover:border-ink-secondary',
  )
}

/** Raised pill that combines a field's main actions, such as search and locate. */
export const chipControlStyles =
  'flex items-center rounded-md border border-line-control bg-surface p-1 shadow-md transition'
