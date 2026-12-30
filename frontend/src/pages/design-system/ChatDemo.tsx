import { Fragment, useRef, useState } from 'react'
import {
  ChatPicker,
  DateOfBirthStep,
  LocationStep,
  MessageBubble,
  PhotosStep,
  QuickReplies,
} from '../../components/chat'
import { Button, ChipGroup } from '../../components/ui'
import { interests } from './samples'

const questions = [
  'What are you hoping to find?',
  'What do you enjoy? Choose up to three.',
  'When were you born?',
  'Where are you based?',
  'Last one. Would you like to add some photos?',
]

interface StepProps {
  onAnswer: (answer: string) => void
}

function InterestsStep({ onAnswer }: StepProps) {
  const [selected, setSelected] = useState<string[]>([])
  return (
    <ChatPicker
      canConfirm={selected.length > 0}
      onConfirm={() => onAnswer(selected.join(', '))}
    >
      <ChipGroup
        label="Interests"
        options={interests}
        max={3}
        value={selected}
        onChange={setSelected}
      />
    </ChatPicker>
  )
}

/** Playable conversation that uses every picker. Nothing is saved. */
export function ChatDemo() {
  const [answers, setAnswers] = useState<string[]>([])
  const logRef = useRef<HTMLDivElement>(null)

  // The answered picker disappears, so keep focus in the conversation.
  const focusLog = () => logRef.current?.focus({ preventScroll: true })

  const answer = (text: string) => {
    setAnswers([...answers, text])
    focusLog()
  }

  const isFinished = answers.length === questions.length

  return (
    <div
      ref={logRef}
      role="log"
      aria-label="Demo conversation"
      tabIndex={-1}
      className="max-w-chat rounded-lg border border-line p-3 sm:p-6"
    >
      <ol>
        {questions.slice(0, answers.length + 1).map((question, index) => (
          <Fragment key={question}>
            <MessageBubble sender="priya">{question}</MessageBubble>
            {answers[index] !== undefined && (
              <MessageBubble sender="user">{answers[index]}</MessageBubble>
            )}
          </Fragment>
        ))}
        {isFinished && (
          <MessageBubble sender="priya">
            Thank you. That’s the end of the demo.
          </MessageBubble>
        )}
      </ol>

      {answers.length === 0 && (
        <QuickReplies
          className="mt-4 pl-11"
          options={['Long-term', 'Something casual', 'New friends']}
          onSelect={answer}
        />
      )}
      {answers.length === 1 && <InterestsStep onAnswer={answer} />}
      {answers.length === 2 && (
        <DateOfBirthStep onAnswer={(_date, text) => answer(text)} />
      )}
      {answers.length === 3 && (
        <LocationStep onAnswer={({ name }) => answer(name)} />
      )}
      {answers.length === 4 && (
        <PhotosStep
          hint="Photos stay on this device in the demo."
          onAnswer={(_photos, text) => answer(text)}
          onSkip={() => answer('Not now')}
        />
      )}
      {isFinished && (
        <div className="mt-4 pl-11">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setAnswers([])
              focusLog()
            }}
          >
            Start again
          </Button>
        </div>
      )}
    </div>
  )
}
