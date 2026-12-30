import { useState, type SubmitEvent } from 'react'
import type { BioReview } from '../../api/chat'
import { useSaveAnswer } from '../../hooks/useSaveAnswer'
import { Button, Card, Textarea } from '../ui'

interface BioReviewCardProps {
  bio: BioReview
  /** Receives what the user would say, once the bio is saved. */
  onSaved: (text: string) => void
  onRequestAnother: () => void
}

/** Lets the user decide on the bio in Priya's message above. */
export function BioReviewCard({
  bio,
  onSaved,
  onRequestAnother,
}: BioReviewCardProps) {
  const { isSaving, error, approveBio, saveBio } = useSaveAnswer()
  const [draft, setDraft] = useState<string | null>(null)
  const isEditing = draft !== null

  const approve = async () => {
    if (await approveBio(bio.text)) onSaved('I’m happy with this bio')
  }

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (draft?.trim() && (await saveBio(draft.trim()))) {
      onSaved('I edited the bio and saved it')
    }
  }

  return (
    <Card
      role="group"
      aria-label="Your bio"
      className="mt-4 max-w-dialog sm:ml-11"
    >
      {isEditing ? (
        <form onSubmit={handleSubmit}>
          <Textarea
            label="Your bio"
            hint={`${draft.length} of ${bio.maxLength} characters`}
            error={error}
            value={draft}
            maxLength={bio.maxLength}
            rows={5}
            readOnly={isSaving}
            // Opened by a button that is gone now.
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="mt-4 flex justify-end gap-2">
            <Button
              variant="ghost"
              disabled={isSaving}
              onClick={() => setDraft(null)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={isSaving} disabled={!draft.trim()}>
              Save bio
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-sm text-ink-secondary">
            Your profile only gets a bio you approve.
          </p>
          {error && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button loading={isSaving} onClick={() => void approve()}>
              Use this bio
            </Button>
            <Button
              variant="secondary"
              disabled={isSaving}
              onClick={() => setDraft(bio.text)}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              disabled={isSaving}
              onClick={onRequestAnother}
            >
              Suggest another
            </Button>
          </div>
        </>
      )}
    </Card>
  )
}
