import {
  useRef,
  useState,
  type KeyboardEvent,
  type SubmitEvent,
} from 'react'
import { Button } from '../ui'
import { SendIcon } from '../ui/icons'

const MAX_MESSAGE_LENGTH = 2000
const IME_KEY_CODE = 229

interface MessageComposerProps {
  label: string
  /** Blocks sending, but not typing. */
  busy?: boolean
  /** Returns whether the message was accepted; the draft is kept if not. */
  onSend: (text: string) => boolean
}

export function MessageComposer({
  label,
  busy = false,
  onSend,
}: MessageComposerProps) {
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (onSend(draft)) setDraft('')
    inputRef.current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter also confirms text in input methods such as Japanese. Safari only
    // reveals that through the legacy key code.
    const isComposing =
      event.nativeEvent.isComposing || event.keyCode === IME_KEY_CODE
    if (event.key !== 'Enter' || event.shiftKey || isComposing) return
    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex items-end gap-2 rounded-lg border border-line-control bg-surface p-1.5 shadow-md transition has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-accent-strong"
    >
      <textarea
        ref={inputRef}
        rows={1}
        value={draft}
        maxLength={MAX_MESSAGE_LENGTH}
        enterKeyHint="send"
        aria-label={label}
        placeholder={label}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleKeyDown}
        className="field-sizing-content max-h-36 min-h-control min-w-0 flex-1 resize-none bg-transparent px-2.5 py-2.5 text-base outline-none placeholder:text-ink-secondary"
      />
      <Button
        type="submit"
        size="icon"
        aria-label="Send message"
        disabled={busy || !draft.trim()}
      >
        <SendIcon />
      </Button>
    </form>
  )
}
