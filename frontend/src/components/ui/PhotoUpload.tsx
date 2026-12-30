import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
} from 'react'
import { cn } from '../../lib/cn'
import { Badge } from './Badge'
import { FieldGroup } from './FieldGroup'
import { chipControlStyles } from './fieldStyles'
import { CameraIcon, CloseIcon } from './icons'

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_SIZE_MB = 10

interface Photo {
  id: string
  file: File
  previewUrl: string
}

export interface PhotoUploadProps {
  label?: string
  hint?: string
  error?: string
  max?: number
  disabled?: boolean
  className?: string
  /** Receives all current photos, main photo first. Nothing is uploaded here. */
  onChange: (photos: File[]) => void
}

function getFileProblem(file: File): string | null {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    return `${file.name} isn’t a JPG, PNG or WebP photo.`
  }
  if (file.size > MAX_SIZE_MB * 1024 * 1024) {
    return `${file.name} is larger than ${MAX_SIZE_MB} MB.`
  }
  return null
}

/** Choose photos from the device, or drop them in, with previews. */
export function PhotoUpload({
  label = 'Photos',
  hint,
  error,
  max = 6,
  disabled = false,
  className,
  onChange,
}: PhotoUploadProps) {
  const inputId = useId()
  const groupRef = useRef<HTMLDivElement>(null)
  const [photos, setPhotos] = useState<Photo[]>([])
  const [problem, setProblem] = useState<string>()
  const [isDraggingOver, setIsDraggingOver] = useState(false)

  // Previews hold the file in memory until released.
  const previewUrls = useRef(new Set<string>())
  useEffect(() => {
    const urls = previewUrls.current
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  const update = (next: Photo[]) => {
    setPhotos(next)
    onChange(next.map(({ file }) => file))
  }

  const add = (files: File[]) => {
    if (files.length === 0) return
    const problems = files.map(getFileProblem).filter((item) => item !== null)
    const valid = files.filter((file) => getFileProblem(file) === null)
    const accepted = valid.slice(0, max - photos.length)
    if (accepted.length < valid.length) {
      problems.push(`You can add up to ${max} photos.`)
    }
    setProblem(problems.join(' ') || undefined)
    if (accepted.length === 0) return

    update([
      ...photos,
      ...accepted.map((file) => {
        const previewUrl = URL.createObjectURL(file)
        previewUrls.current.add(previewUrl)
        return { id: crypto.randomUUID(), file, previewUrl }
      }),
    ])
  }

  const remove = (photo: Photo) => {
    URL.revokeObjectURL(photo.previewUrl)
    previewUrls.current.delete(photo.previewUrl)
    update(photos.filter(({ id }) => id !== photo.id))
  }

  const isFull = photos.length >= max

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setIsDraggingOver(false)
    if (!disabled) add(Array.from(event.dataTransfer.files))
  }

  return (
    <FieldGroup
      ref={groupRef}
      label={label}
      hint={hint}
      error={error ?? problem}
      className={className}
    >
      <div className="relative">
        <input
          id={inputId}
          type="file"
          multiple
          accept={ACCEPTED_TYPES.join(',')}
          disabled={disabled || isFull}
          onChange={(event) => {
            add(Array.from(event.target.files ?? []))
            // Allows choosing the same file again after removing it.
            event.target.value = ''
          }}
          className="peer sr-only"
        />
        <label
          htmlFor={inputId}
          onDragOver={(event) => {
            event.preventDefault()
            setIsDraggingOver(true)
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
          className={cn(
            chipControlStyles,
            'cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-accent-strong peer-enabled:hover:border-ink-secondary peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
            isDraggingOver && 'border-accent-strong bg-accent-soft',
          )}
        >
          <span className="pl-2 text-accent-strong">
            <CameraIcon />
          </span>
          <span className="flex h-control min-w-0 flex-1 items-center px-2 text-base">
            {isFull ? 'All photos added' : 'Add photos'}
          </span>
          <span aria-hidden="true" className="h-6 border-l border-line" />
          <span className="px-3.5 text-sm font-medium text-ink-secondary">
            {photos.length} of {max}
          </span>
        </label>
      </div>
      {photos.length > 0 && (
        <ul className="mt-1.5 grid grid-cols-3 gap-2 sm:gap-3">
          {photos.map((photo, index) => (
            <li
              key={photo.id}
              className="relative aspect-3/4 overflow-hidden rounded-md border border-line bg-canvas"
            >
              <img
                src={photo.previewUrl}
                alt={`Photo ${index + 1}`}
                onError={() => {
                  remove(photo)
                  setProblem(`${photo.file.name} couldn’t be opened.`)
                }}
                className="size-full object-cover"
              />
              {index === 0 && (
                <span className="absolute bottom-1.5 left-1.5 flex">
                  <Badge className="bg-surface">Main</Badge>
                </span>
              )}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove photo ${index + 1}`}
                  onClick={() => {
                    remove(photo)
                    setProblem(undefined)
                    groupRef.current?.focus()
                  }}
                  // Full touch target around a smaller visible button.
                  className="group absolute top-0 right-0 grid size-control cursor-pointer place-items-center rounded-md focus-visible:-outline-offset-4"
                >
                  <span className="grid size-7 place-items-center rounded-full bg-surface text-ink shadow-md transition group-hover:bg-accent-soft">
                    <CloseIcon />
                  </span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </FieldGroup>
  )
}
