import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { AccountMenu } from '../components/auth/AccountMenu'
import { isOptionsRequest } from '../api/chat'
import {
  AnswerOptions,
  BioReviewCard,
  MessageBubble,
  MessageComposer,
  RequestedPicker,
  TypingIndicator,
} from '../components/chat'
import { Avatar, Button, ButtonLink } from '../components/ui'
import { AlertIcon, BackIcon } from '../components/ui/icons'
import { useChat } from '../hooks/useChat'
import { useStickToBottom } from '../hooks/useStickToBottom'
import { useProfileStatus } from '../profile/ProfileContext'

export function ChatPage() {
  const {
    messages,
    isReplying,
    problem,
    picker: requestedInput,
    bio,
    send,
    retry,
    closeBio,
  } = useChat()
  const options =
    requestedInput && isOptionsRequest(requestedInput) ? requestedInput : null
  const picker =
    requestedInput && !isOptionsRequest(requestedInput) ? requestedInput : null
  const [selectedLabels, setSelectedLabels] = useState<string[]>([])
  const [isPickerSaving, setIsPickerSaving] = useState(false)
  const navigate = useNavigate()
  const { state: profileState, refresh } = useProfileStatus()
  const { containerRef, contentRef, onScroll, scrollToBottom } =
    useStickToBottom()

  const handleSend = (text: string): boolean => {
    const accepted = send(text)
    if (accepted) {
      setSelectedLabels([])
      scrollToBottom()
    }
    return accepted
  }

  // Typing adds to the selected options, which would be lost otherwise.
  const handleTyped = (text: string): boolean =>
    text.trim() !== '' &&
    !isPickerSaving &&
    handleSend([...selectedLabels, text].join(', '))

  // The tapped button disappears, so keep keyboard focus in the conversation.
  const focusLog = () => containerRef.current?.focus({ preventScroll: true })

  // Closes the keyboard of a phone, which would cover the picker, unless the
  // user is already writing something.
  useEffect(() => {
    const focused = document.activeElement
    const isWriting =
      focused instanceof HTMLTextAreaElement && focused.value !== ''
    if (picker && !isWriting) {
      containerRef.current?.focus({ preventScroll: true })
    }
  }, [picker, containerRef])

  // Priya's tools may have changed the profile.
  useEffect(() => {
    if (!isReplying) void refresh()
  }, [isReplying, refresh])

  const isCompleted =
    profileState.status === 'loading'
      ? undefined
      : profileState.profile?.isCompleted
  const wasIncomplete = useRef(false)
  useEffect(() => {
    if (isCompleted === false) wasIncomplete.current = true
    // Onboarding ends here. Later visits to the chat stay in the chat.
    if (isCompleted && wasIncomplete.current) {
      void navigate('/home', { replace: true })
    }
  }, [isCompleted, navigate])

  const handleBioSaved = async (text: string) => {
    const profile = await refresh()
    // The bio was the last detail, so there is nothing left to talk about.
    if (profile?.isComplete && !isCompleted) closeBio()
    else sendAnswer(text)
  }

  const sendAnswer = (text: string) => {
    handleSend(text)
    focusLog()
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-line bg-surface px-gutter pt-safe-top">
        <div className="mx-auto flex max-w-chat items-center gap-3 py-2.5">
          {isCompleted && (
            <ButtonLink
              to="/home"
              variant="ghost"
              size="icon"
              aria-label="Back to home"
              className="-ml-3"
            >
              <BackIcon />
            </ButtonLink>
          )}
          <span aria-hidden="true" className="flex">
            <Avatar name="Priya" />
          </span>
          <div className="min-w-0">
            <h1 className="leading-tight font-semibold">Priya</h1>
            <p className="text-caption text-ink-secondary">
              Your AI matchmaker
            </p>
          </div>
          <div className="-mr-3 ml-auto">
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        <div
          ref={containerRef}
          onScroll={onScroll}
          role="log"
          aria-label="Conversation with Priya"
          tabIndex={0}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-gutter focus-visible:-outline-offset-2"
        >
          <div ref={contentRef} className="mx-auto max-w-chat py-6">
            <ol>
              {messages.map(({ id, sender, text }, index) => (
                <MessageBubble
                  key={id}
                  sender={sender}
                  startsGroup={messages[index - 1]?.sender !== sender}
                >
                  {text}
                </MessageBubble>
              ))}
              {isReplying && (
                <MessageBubble sender="priya">
                  <TypingIndicator />
                </MessageBubble>
              )}
            </ol>

            {picker && (
              <RequestedPicker
                key={messages.at(-1)?.id}
                request={picker}
                onAnswer={sendAnswer}
                onSavingChange={setIsPickerSaving}
              />
            )}

            {bio && (
              <BioReviewCard
                key={messages.at(-1)?.id}
                bio={bio}
                onSaved={handleBioSaved}
                onRequestAnother={() =>
                  sendAnswer('Please suggest a different bio')
                }
              />
            )}

            {profileState.status === 'error' && !isReplying && (
              <div
                role="alert"
                className="mt-4 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm text-danger"
              >
                <p className="flex items-center gap-1.5">
                  <AlertIcon />
                  {profileState.profile?.isComplete
                    ? 'Everything is there, but your profile couldn’t be completed.'
                    : 'Couldn’t check your profile.'}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void refresh()}
                >
                  Check again
                </Button>
              </div>
            )}

            {problem && (
              <div className="mt-4 flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-sm text-danger">
                <p className="flex items-center gap-1.5">
                  <AlertIcon />
                  {problem.message}
                </p>
                {!problem.isBlocked && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      retry()
                      focusLog()
                    }}
                  >
                    Try again
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="px-gutter pb-safe-bottom">
          <div className="mx-auto max-w-chat pb-3 sm:pb-6">
            {options && (
              <AnswerOptions
                key={messages.at(-1)?.id}
                request={options}
                selected={selectedLabels}
                onSelect={setSelectedLabels}
                onAnswer={sendAnswer}
              />
            )}
            <MessageComposer
              label="Message Priya"
              busy={isReplying || isPickerSaving}
              onSend={handleTyped}
            />
          </div>
        </div>
      </main>
    </div>
  )
}
