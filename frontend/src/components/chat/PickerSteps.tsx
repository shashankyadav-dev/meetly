import { useState } from 'react'
import { findPlaceAt, searchPlaces, type Place } from '../../api/places'
import { DateOfBirthPicker, LocationPicker, PhotoUpload } from '../ui'
import { ChatPicker } from './ChatPicker'

interface PickerStepProps<T> {
  label?: string
  /** While the answer is being saved. */
  busy?: boolean
  error?: string
  /** Receives the answer, and how the user would say it in the chat. */
  onAnswer: (value: T, text: string) => void
  onSkip?: () => void
}

const formatDate = (isoDate: string) =>
  new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(isoDate))

export function DateOfBirthStep({
  label,
  busy = false,
  error,
  minAge,
  onAnswer,
  onSkip,
}: PickerStepProps<string> & { minAge?: number }) {
  const [date, setDate] = useState<string | null>(null)
  return (
    <ChatPicker
      busy={busy}
      canConfirm={date !== null}
      onConfirm={() => date && onAnswer(date, formatDate(date))}
      onSkip={onSkip}
    >
      <DateOfBirthPicker
        label={label}
        error={error}
        minAge={minAge}
        disabled={busy}
        onChange={setDate}
      />
    </ChatPicker>
  )
}

export function LocationStep({
  label,
  busy = false,
  error,
  initialQuery,
  onAnswer,
  onSkip,
}: PickerStepProps<Omit<Place, 'id'>> & { initialQuery?: string }) {
  const [place, setPlace] = useState<Place | null>(null)

  const confirm = () => {
    if (!place) return
    const { id: _id, ...answer } = place
    onAnswer(answer, [place.name, place.region].filter(Boolean).join(', '))
  }

  return (
    <ChatPicker
      busy={busy}
      canConfirm={place !== null}
      onConfirm={confirm}
      onSkip={onSkip}
    >
      <LocationPicker
        label={label}
        error={error}
        disabled={busy}
        initialQuery={initialQuery}
        search={searchPlaces}
        findPlaceAt={findPlaceAt}
        onChange={setPlace}
      />
    </ChatPicker>
  )
}

export function PhotosStep({
  label,
  busy = false,
  error,
  hint,
  max,
  onAnswer,
  onSkip,
}: PickerStepProps<File[]> & { hint?: string; max?: number }) {
  const [photos, setPhotos] = useState<File[]>([])
  return (
    <ChatPicker
      busy={busy}
      canConfirm={photos.length > 0}
      onConfirm={() =>
        onAnswer(
          photos,
          photos.length === 1 ? '1 photo' : `${photos.length} photos`,
        )
      }
      onSkip={onSkip}
    >
      <PhotoUpload
        label={label}
        error={error}
        hint={hint}
        max={max}
        disabled={busy}
        onChange={setPhotos}
      />
    </ChatPicker>
  )
}
