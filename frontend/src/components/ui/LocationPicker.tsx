import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react'
import type { Place } from '../../api/places'
import { cn } from '../../lib/cn'
import {
  getApproximatePosition,
  LocationPermissionError,
  type Coordinates,
} from '../../lib/geolocation'
import { Button } from './Button'
import { Field } from './Field'
import { chipControlStyles } from './fieldStyles'
import { LocateIcon, PinIcon } from './icons'
import { PlaceMap } from './PlaceMap'

const SEARCH_DELAY_MS = 400
const MIN_QUERY_LENGTH = 2

/** Empty when the text is too short to search for. */
const toQuery = (text: string) => {
  const query = text.trim()
  return query.length >= MIN_QUERY_LENGTH ? query : ''
}

const problems = {
  search: 'Couldn’t search places. Check your connection, then type again.',
  permission:
    'Location access is blocked. Allow it in your browser settings, or search for a place.',
  position: 'Couldn’t find your location. Search for a place instead.',
}

export interface LocationPickerProps {
  label?: string
  hint?: string
  error?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  /** Searched for at once. The user still has to choose a result. */
  initialQuery?: string
  /** Finds places by name. Pass a stable function: a new one searches again. */
  search: (query: string, signal: AbortSignal) => Promise<Place[]>
  /** Finds the place at the user's approximate position. */
  findPlaceAt: (
    position: Coordinates,
    signal: AbortSignal,
  ) => Promise<Place | null>
  /** Receives null as soon as the text no longer matches the chosen place. */
  onChange: (place: Place | null) => void
}

/** Map with one control for searching a place or using the current position. */
export function LocationPicker({
  label = 'Location',
  hint,
  error,
  placeholder = 'Search for a place',
  disabled = false,
  className,
  initialQuery = '',
  search,
  findPlaceAt,
  onChange,
}: LocationPickerProps) {
  const listId = useId()
  const [text, setText] = useState(initialQuery)
  /** Empty when no search is wanted, such as after picking a place. */
  const [query, setQuery] = useState(() => toQuery(initialQuery))
  const [results, setResults] = useState<Place[] | null>(null)
  const [selected, setSelected] = useState<Place | null>(null)
  const [problem, setProblem] = useState<keyof typeof problems>()
  const [isLocating, setIsLocating] = useState(false)
  const [isOpen, setIsOpen] = useState(initialQuery !== '')
  const [activeIndex, setActiveIndex] = useState(-1)
  const locateRequest = useRef<AbortController>(null)

  useEffect(() => {
    if (!query) return
    const request = new AbortController()

    const runSearch = async () => {
      try {
        const found = await search(query, request.signal)
        if (!request.signal.aborted) setResults(found)
      } catch (reason) {
        if (request.signal.aborted) return
        console.error('Place search failed', reason)
        setProblem('search')
      }
    }
    const timer = setTimeout(() => void runSearch(), SEARCH_DELAY_MS)

    return () => {
      clearTimeout(timer)
      request.abort()
    }
  }, [query, search])

  useEffect(() => () => locateRequest.current?.abort(), [])

  const startSearch = (nextQuery: string) => {
    locateRequest.current?.abort()
    setIsLocating(false)
    setQuery(nextQuery)
    setResults(null)
    setProblem(undefined)
    setActiveIndex(-1)
  }

  const select = (place: Place | null) => {
    setSelected(place)
    onChange(place)
  }

  const handleTextChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextText = event.target.value
    setText(nextText)
    setIsOpen(true)
    startSearch(toQuery(nextText))
    select(null)
  }

  const pick = (place: Place) => {
    setText([place.name, place.region].filter(Boolean).join(', '))
    setIsOpen(false)
    startSearch('')
    select(place)
  }

  const locate = async () => {
    startSearch('')
    const request = new AbortController()
    locateRequest.current = request
    setIsLocating(true)

    try {
      const position = await getApproximatePosition()
      if (request.signal.aborted) return
      const place = await findPlaceAt(position, request.signal)
      if (request.signal.aborted) return
      if (place) pick(place)
      else setProblem('position')
    } catch (reason) {
      if (request.signal.aborted) return
      if (reason instanceof LocationPermissionError) {
        setProblem('permission')
      } else {
        console.error('Could not locate the user', reason)
        setProblem('position')
      }
    }
    setIsLocating(false)
  }

  const places = isOpen && results ? results : []

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (places.length === 0) return
    const active = places[activeIndex]

    if (event.key === 'ArrowDown') {
      setActiveIndex((activeIndex + 1) % places.length)
    } else if (event.key === 'ArrowUp') {
      setActiveIndex(activeIndex <= 0 ? places.length - 1 : activeIndex - 1)
    } else if (event.key === 'Enter' && active) {
      pick(active)
    } else if (event.key === 'Escape') {
      setIsOpen(false)
    } else {
      return
    }
    event.preventDefault()
  }

  const isSearching = query !== '' && !results && !problem
  const isEmpty = isOpen && results?.length === 0
  const shownError = error ?? (problem && problems[problem])
  const optionId = (index: number) => `${listId}-${index}`

  return (
    <div className={cn('w-full min-w-0', className)}>
      <Field
        id={undefined}
        required={undefined}
        className={undefined}
        label={label}
        hint={hint}
        error={shownError}
        loading={isSearching}
      >
        {({ className: _fieldStyles, ...control }) => (
          <div
            className={cn(
              '@container relative h-72 overflow-hidden rounded-lg border',
              shownError ? 'border-danger' : 'border-line',
              disabled && 'opacity-60',
            )}
          >
            <PlaceMap position={selected} />

            {/* Over the map and inside its box, so a scrolling chat or modal
                never cuts the results off. */}
            <div className="absolute inset-x-2 top-2 flex flex-col gap-1.5">
              <div className={cn(
                  chipControlStyles,
                  'has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-accent-strong',
                )}>
                <span className="pl-2 text-accent-strong">
                  <PinIcon />
                </span>
                <input
                  {...control}
                  role="combobox"
                  autoComplete="off"
                  aria-autocomplete="list"
                  aria-expanded={places.length > 0}
                  aria-controls={places.length > 0 ? listId : undefined}
                  aria-activedescendant={
                    places[activeIndex] ? optionId(activeIndex) : undefined
                  }
                  value={text}
                  placeholder={placeholder}
                  disabled={disabled}
                  onChange={handleTextChange}
                  onKeyDown={handleKeyDown}
                  onFocus={() => setIsOpen(true)}
                  onBlur={() => setIsOpen(false)}
                  className="h-control min-w-0 flex-1 bg-transparent px-2 text-base text-ellipsis outline-none placeholder:text-ink-secondary disabled:cursor-not-allowed"
                />
                <span aria-hidden="true" className="h-6 border-l border-line" />
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-1"
                  loading={isLocating}
                  disabled={disabled}
                  onClick={() => void locate()}
                >
                  <LocateIcon />
                  <span className="sr-only @min-[19rem]:not-sr-only">
                    Locate me
                  </span>
                </Button>
              </div>

              {places.length > 0 && (
                <ul
                  id={listId}
                  role="listbox"
                  aria-label={label}
                  className="max-h-50 overflow-y-auto overscroll-contain rounded-md border border-line bg-surface p-1 shadow-md"
                >
                  {places.map((place, index) => (
                    <li
                      key={place.id}
                      id={optionId(index)}
                      ref={(element) => {
                        if (index === activeIndex) {
                          element?.scrollIntoView({ block: 'nearest' })
                        }
                      }}
                      role="option"
                      aria-selected={index === activeIndex}
                      // Keeps focus in the input, so blur cannot close the
                      // list before the click arrives.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => pick(place)}
                      className={cn(
                        'flex min-h-control cursor-pointer items-center rounded-sm px-2.5 py-1.5 text-sm transition hover:bg-canvas',
                        index === activeIndex && 'bg-accent-soft',
                      )}
                    >
                      <span className="min-w-0">
                        <span className="font-medium">{place.name}</span>{' '}
                        <span className="text-ink-secondary">
                          {place.region}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p
                role="status"
                className={
                  isEmpty
                    ? 'rounded-md border border-line bg-surface px-3.5 py-2.5 text-sm shadow-md'
                    : 'sr-only'
                }
              >
                {isEmpty && 'No places found. Check the spelling.'}
                {places.length > 0 &&
                  `${places.length} ${places.length === 1 ? 'place' : 'places'} found`}
              </p>
            </div>
          </div>
        )}
      </Field>
    </div>
  )
}
