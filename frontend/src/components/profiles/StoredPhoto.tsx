import { usePhoto } from '../../hooks/usePhoto'
import { Button, Spinner } from '../ui'

interface StoredPhotoProps {
  photoId: string
  alt: string
}

/** Fills its container with a photo from the backend. */
export function StoredPhoto({ photoId, alt }: StoredPhotoProps) {
  const { state, reload, reportBroken } = usePhoto(photoId)

  if (state.status === 'ready') {
    return (
      <img
        src={state.url}
        alt={alt}
        // Otherwise dragging the image would interrupt a swipe.
        draggable={false}
        onError={reportBroken}
        className="size-full object-cover"
      />
    )
  }
  if (state.status === 'loading') {
    return (
      <div
        role="status"
        className="grid size-full place-items-center text-accent-strong"
      >
        <Spinner />
        <span className="sr-only">Loading {alt}…</span>
      </div>
    )
  }
  return (
    <div
      role="alert"
      className="flex size-full flex-col items-center justify-center gap-2 p-2 text-center text-sm"
    >
      <p>Couldn’t load this photo.</p>
      <Button
        variant="secondary"
        size="sm"
        aria-label={`Try again to load ${alt}`}
        onClick={reload}
      >
        Try again
      </Button>
    </div>
  )
}
