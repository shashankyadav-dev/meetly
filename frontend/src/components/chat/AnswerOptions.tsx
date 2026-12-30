import type { Choice, OptionsRequest } from '../../api/chat'
import { useSaveAnswer } from '../../hooks/useSaveAnswer'
import { Button, ChipGroup } from '../ui'
import { QuickReplies } from './QuickReplies'

interface AnswerOptionsProps {
  request: OptionsRequest
  /** Labels selected so far, when several are possible. */
  selected: string[]
  onSelect: (labels: string[]) => void
  /** Receives what the user would say, once the answer is saved. */
  onAnswer: (text: string) => void
}

/** "None" replaces the other choices, and any other choice replaces "None". */
function resolveExclusive(
  choices: Choice[],
  previous: string[],
  next: string[],
): string[] {
  const added = next.find((label) => !previous.includes(label))
  const isExclusive = (label: string) =>
    choices.some((choice) => choice.label === label && choice.isExclusive)
  if (added === undefined) return next
  return isExclusive(added)
    ? [added]
    : next.filter((label) => !isExclusive(label))
}

/** Choices for Priya's question, above the text input. */
export function AnswerOptions({
  request,
  selected,
  onSelect,
  onAnswer,
}: AnswerOptionsProps) {
  const { isSaving, error, saveAnswer } = useSaveAnswer()
  const { field, label, choices } = request
  const labels = choices.map((choice) => choice.label)
  const toValue = (wanted: string) =>
    choices.find((choice) => choice.label === wanted)?.value

  const answerOne = async (option: string) => {
    if (await saveAnswer(field, toValue(option))) onAnswer(option)
  }
  const answerSeveral = async () => {
    if (await saveAnswer(field, selected.map(toValue))) {
      onAnswer(selected.join(', '))
    }
  }

  return (
    <div className="pt-2 pb-3">
      {request.inputMethod === 'single_select' ? (
        <>
          <QuickReplies
            options={labels}
            disabled={isSaving}
            onSelect={(option) => void answerOne(option)}
          />
          {error && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {error}
            </p>
          )}
        </>
      ) : (
        <>
          {/* Only the chips scroll, so Continue is always in view. */}
          <div className="max-h-[38dvh] overflow-y-auto">
            <ChipGroup
              label={label}
              error={error}
              options={labels}
              value={selected}
              max={request.maxChoices}
              disabled={isSaving}
              onChange={(next) =>
                onSelect(resolveExclusive(choices, selected, next))
              }
            />
          </div>
          <div className="mt-2 flex justify-end">
            <Button
              size="sm"
              loading={isSaving}
              disabled={selected.length === 0}
              onClick={() => void answerSeveral()}
            >
              Continue
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
