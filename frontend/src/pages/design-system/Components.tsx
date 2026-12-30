import { useState } from 'react'
import {
  MessageBubble,
  MessageComposer,
  TypingIndicator,
} from '../../components/chat'
import {
  Avatar,
  Badge,
  Button,
  ButtonLink,
  Card,
  Chip,
  Input,
  Modal,
  Textarea,
} from '../../components/ui'
import { SendIcon } from '../../components/ui/icons'
import { Section } from './Section'

const goals = ['Long-term', 'Something casual', 'New friends']

const sampleImage =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Crect width='40' height='40' fill='%23829486'/%3E%3Ccircle cx='20' cy='16' r='7' fill='%23f8f7f4'/%3E%3Cellipse cx='20' cy='38' rx='13' ry='12' fill='%23f8f7f4'/%3E%3C/svg%3E"

function ChipExample() {
  const [selected, setSelected] = useState('Long-term')

  return (
    <div role="group" aria-label="Looking for" className="flex flex-wrap gap-2">
      {goals.map((goal) => (
        <Chip
          key={goal}
          selected={goal === selected}
          onClick={() => setSelected(goal)}
        >
          {goal}
        </Chip>
      ))}
      <Chip disabled>Disabled</Chip>
    </div>
  )
}

function ModalExample() {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Open modal
      </Button>
      <Modal
        open={open}
        onClose={close}
        title="Edit your profile"
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button onClick={close}>Save</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input label="First name" placeholder="Ada" />
          <Textarea label="About you" hint="Shown on your profile." />
        </div>
      </Modal>
    </>
  )
}

export function Components() {
  return (
    <>
      <Section title="Button" description="One primary action per view.">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm">Small</Button>
            <Button loading>Loading</Button>
            <Button variant="secondary" loading>
              Loading
            </Button>
            <Button disabled>Disabled</Button>
            <ButtonLink to="/" variant="secondary">
              Link
            </ButtonLink>
            <Button size="icon" aria-label="Icon button">
              <SendIcon />
            </Button>
          </div>
        </div>
      </Section>

      <Section title="Input" description="Always labelled. Errors say how to fix them.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Input label="Name" placeholder="Ada Lovelace" required />
          <Input label="Profile link" hint="Letters, numbers and dashes." />
          <Input
            label="Email"
            type="email"
            defaultValue="ada@"
            error="Enter a full address, like ada@example.com."
          />
          <Input label="Username" defaultValue="ada" hint="Checking availability…" loading />
          <Input label="Time zone" defaultValue="UTC" disabled />
        </div>
      </Section>

      <Section title="Textarea" description="Same states as Input, resizable vertically.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Textarea label="Notes" placeholder="Anything to add?" />
          <Textarea label="Reason" error="Add a short reason." />
          <Textarea label="Summary" defaultValue="Draft" hint="Saving…" loading />
          <Textarea label="Transcript" defaultValue="Not available" disabled />
        </div>
      </Section>

      <Section title="Card" description="Groups related content on a white surface.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <h3 className="font-medium">Static card</h3>
            <p className="mt-1 text-sm text-ink-secondary">For grouping content.</p>
          </Card>
          <Card interactive>
            <h3 className="font-medium">
              {/* after:inset-0 stretches the link over the whole card. */}
              <a
                href="#design-system"
                className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent-strong"
              >
                Interactive card
              </a>
            </h3>
            <p className="mt-1 text-sm text-ink-secondary">
              Responds to hover and keyboard focus.
            </p>
          </Card>
        </div>
      </Section>

      <Section title="Badge" description="Static status labels.">
        <div className="flex flex-wrap gap-2">
          <Badge>New</Badge>
          <Badge tone="accent">Match</Badge>
          <Badge tone="success">Verified</Badge>
          <Badge tone="danger">Blocked</Badge>
        </div>
      </Section>

      <Section title="Chip" description="Toggles for filters and choices.">
        <ChipExample />
      </Section>

      <Section title="Avatar" description="Falls back to initials without an image.">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name="Ada Lovelace" size="sm" />
          <Avatar name="Grace Hopper" />
          <Avatar name="Alan Turing" size="lg" />
          <Avatar name="Sample person" size="lg" src={sampleImage} />
        </div>
      </Section>

      <Section title="Modal" description="Bottom sheet on phones, centred dialog on larger screens.">
        <ModalExample />
      </Section>

      <Section title="Chat messages" description="Messages group by sender. The composer grows with its text.">
        <div className="max-w-chat space-y-6">
          <ol>
            <MessageBubble sender="priya">Hi, I’m Priya.</MessageBubble>
            <MessageBubble sender="priya" startsGroup={false}>
              What are you hoping to find?
            </MessageBubble>
            <MessageBubble sender="user">Someone kind.</MessageBubble>
            <MessageBubble sender="priya">
              <TypingIndicator />
            </MessageBubble>
          </ol>
          <MessageComposer label="Example message" onSend={() => true} />
        </div>
      </Section>
    </>
  )
}
