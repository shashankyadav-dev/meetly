import { useEffect } from 'react'
import type { PickerRequest } from '../../api/chat'
import { useSaveAnswer } from '../../hooks/useSaveAnswer'
import { DateOfBirthStep, LocationStep, PhotosStep } from './PickerSteps'

interface RequestedPickerProps {
  request: PickerRequest
  /** Receives what the user would say, once the answer is saved. */
  onAnswer: (text: string) => void
  /** Closing the picker while it saves would cancel the request. */
  onSavingChange: (isSaving: boolean) => void
}

/** The picker Priya has asked for. Saves the answer to the profile. */
export function RequestedPicker({
  request,
  onAnswer,
  onSavingChange,
}: RequestedPickerProps) {
  const { isSaving, error, saveAnswer, savePhotos } = useSaveAnswer()

  useEffect(() => {
    onSavingChange(isSaving)
    return () => onSavingChange(false)
  }, [isSaving, onSavingChange])

  const answer = async (value: unknown, text: string) => {
    if (await saveAnswer(request.field, value)) onAnswer(text)
  }
  const shared = {
    label: request.label,
    busy: isSaving,
    error,
    onSkip: () => onAnswer('Not now'),
  }

  switch (request.inputMethod) {
    case 'date_picker':
      return (
        <DateOfBirthStep
          {...shared}
          minAge={request.minAge}
          onAnswer={answer}
        />
      )
    case 'location_picker':
      return (
        <LocationStep
          {...shared}
          initialQuery={request.place}
          onAnswer={answer}
        />
      )
    case 'photo_upload':
      return (
        <PhotosStep
          {...shared}
          max={request.maxPhotos}
          hint="The first one is your main photo."
          onAnswer={async (photos, text) => {
            if (await savePhotos(photos)) onAnswer(`I added ${text}`)
          }}
        />
      )
  }
}
