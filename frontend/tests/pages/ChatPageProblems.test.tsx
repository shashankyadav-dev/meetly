import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { requestPriyaReply, type PriyaReply } from '../../src/api/chat'
import { ApiError } from '../../src/api/client'
import { fetchProfileStatus, saveProfileAnswer } from '../../src/api/profile'
import { ChatPage } from '../../src/pages/ChatPage'
import { ProfileProvider } from '../../src/profile/ProfileProvider'

vi.mock('../../src/api/chat', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/api/chat')>()),
  requestPriyaReply: vi.fn(),
}))
vi.mock('../../src/api/profile')
vi.mock('../../src/components/auth/AccountMenu', () => ({
  AccountMenu: () => null,
}))

const requestReply = vi.mocked(requestPriyaReply)
const greeting = 'Greeting from the API'
const reply = (
  text: string,
  picker: PriyaReply['picker'] = null,
): PriyaReply => ({ text, picker, bio: null })
const refusal = (status: number, code: string, retryAfterSeconds?: number) =>
  new ApiError(status, {
    error: {
      code,
      message: 'RAW BACKEND TEXT at conversation.ts:42',
      retryAfterSeconds,
    },
  })

const getInput = () => screen.getByRole('textbox', { name: 'Message Priya' })
const getSendButton = () => screen.getByRole('button', { name: 'Send message' })
const queryRetry = () => screen.queryByRole('button', { name: 'Try again' })
const getRetry = () => screen.getByRole('button', { name: 'Try again' })
const getSent = (call: number) =>
  requestReply.mock.calls[call]?.[0].map(({ sender, text }) => [sender, text])
/** What the conversation shows, by sender, without the letter in the avatar. */
const getBubbles = () =>
  screen
    .getAllByRole('listitem')
    .map(({ textContent }) => textContent?.replace(/^PPriya/, 'Priya'))
const type = (value: string) =>
  fireEvent.change(getInput(), { target: { value } })
const say = (text: string) => {
  type(text)
  fireEvent.click(getSendButton())
}
const pass = (seconds: number) =>
  act(() => vi.advanceTimersByTimeAsync(seconds * 1000))

async function openChat(first: PriyaReply | ApiError = reply(greeting)) {
  if (first instanceof ApiError) requestReply.mockRejectedValueOnce(first)
  else requestReply.mockResolvedValueOnce(first)
  render(
    <MemoryRouter>
      <ProfileProvider>
        <ChatPage />
      </ProfileProvider>
    </MemoryRouter>,
  )
  await pass(0)
}

async function sayAndFail(text: string, error: ApiError) {
  requestReply.mockRejectedValueOnce(error)
  say(text)
  await pass(0)
}

beforeEach(() => {
  vi.useFakeTimers()
  requestReply.mockReset()
  vi.mocked(saveProfileAnswer).mockReset()
  vi.mocked(fetchProfileStatus).mockResolvedValue({
    isComplete: false,
    isCompleted: false,
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it.each([
  [429, 'rate_limited', 42, /too quickly/, '0:42'],
  [429, 'assistant_cooldown', 900, /short break/, '15:00'],
  [429, 'daily_budget_reached', 29_521, /today’s limit/, '8 h 13 min'],
])('shows %i %s with the time left', async (status, code, wait, text, time) => {
  await openChat()
  await sayAndFail('Hello', refusal(status, code, wait))

  expect(screen.getByText(text)).toBeInTheDocument()
  // A timer is not read out with every second, unlike the rest of the log.
  expect(screen.getByRole('timer')).toHaveTextContent(time)
  expect(queryRetry()).toBeNull()
  expect(document.body).not.toHaveTextContent(/RAW|conversation\.ts/)
})

it.each([
  [503, 'assistant_busy', /busy/],
  [503, 'usage_check_unavailable', /isn’t available/],
  [504, 'assistant_timeout', /too long/],
  [502, 'assistant_unavailable', /couldn’t reply/],
])('offers a retry at once for %i %s', async (status, code, text) => {
  await openChat()
  await sayAndFail('Hello', refusal(status, code))
  expect(screen.getByText(text)).toBeInTheDocument()
  expect(screen.queryByRole('timer')).toBeNull()
  expect(document.body).not.toHaveTextContent('RAW')

  requestReply.mockResolvedValueOnce(reply('Lovely.'))
  fireEvent.click(getRetry())
  await pass(0)
  expect(getBubbles()).toEqual([
    `Priya: ${greeting}`,
    'You: Hello',
    'Priya: Lovely.',
  ])
  expect(getSent(2)).toEqual([
    ['priya', greeting],
    ['user', 'Hello'],
  ])
})

it('counts down, and lets the user go on only once the wait is over', async () => {
  await openChat()
  await sayAndFail('Hello', refusal(429, 'rate_limited', 3))
  type('A draft')
  expect(getSendButton()).toBeDisabled()
  fireEvent.keyDown(getInput(), { key: 'Enter' })

  await pass(2)
  expect(screen.getByRole('timer')).toHaveTextContent('0:01')
  expect(getSendButton()).toBeDisabled()
  expect(requestReply).toHaveBeenCalledTimes(2)
  // Typing was possible all the time.
  expect(getInput()).toHaveValue('A draft')

  await pass(1)
  expect(screen.queryByRole('timer')).toBeNull()
  expect(getSendButton()).toBeEnabled()
  expect(getRetry()).toBeInTheDocument()
})

it('uses the clock, not the number of ticks, after the device has slept', async () => {
  await openChat()
  await sayAndFail('Hello', refusal(429, 'assistant_cooldown', 900))
  vi.setSystemTime(Date.now() + 899_000)
  await pass(1)
  expect(screen.queryByRole('timer')).toBeNull()
  expect(getRetry()).toBeInTheDocument()
})

it('sends a message that came too quickly again, once', async () => {
  await openChat()
  await sayAndFail('Hello', refusal(429, 'rate_limited', 1))
  expect(getBubbles()).toEqual([`Priya: ${greeting}`, 'You: Hello'])
  await pass(1)

  requestReply.mockReturnValueOnce(new Promise(() => {}))
  const retry = getRetry()
  act(() => {
    retry.click()
    retry.click()
  })
  expect(requestReply).toHaveBeenCalledTimes(3)
  expect(getSent(2)).toEqual([
    ['priya', greeting],
    ['user', 'Hello'],
  ])
  // Pending again: no problem, no retry, nothing to send twice.
  expect(queryRetry()).toBeNull()
  type('More')
  expect(getSendButton()).toBeDisabled()
})

it('does not mix a message refused by a cooldown into the next one', async () => {
  await openChat()
  await sayAndFail('Teach me Java', refusal(429, 'assistant_cooldown', 1))
  await pass(1)

  requestReply.mockResolvedValueOnce(reply('A dating app.'))
  say('What is Meetly?')
  await pass(0)
  expect(getSent(2)).toEqual([
    ['priya', greeting],
    ['user', 'What is Meetly?'],
  ])
  // It still shows what the user has written.
  expect(getBubbles()).toEqual([
    `Priya: ${greeting}`,
    'You: Teach me Java',
    'You: What is Meetly?',
    'Priya: A dating app.',
  ])
})

it('can still send a message refused by a cooldown on request', async () => {
  await openChat()
  // Started in another tab, so this message was fine.
  await sayAndFail('What is Meetly?', refusal(429, 'assistant_cooldown', 1))
  await pass(1)
  requestReply.mockResolvedValueOnce(reply('A dating app.'))
  fireEvent.click(getRetry())
  await pass(0)
  expect(getSent(2)?.at(-1)).toEqual(['user', 'What is Meetly?'])

  requestReply.mockResolvedValueOnce(reply('Welcome.'))
  say('Thanks')
  await pass(0)
  expect(getSent(3)).toHaveLength(4)
})

it('asks for the greeting after a cooldown that was still on', async () => {
  await openChat(refusal(429, 'assistant_cooldown', 2))
  expect(screen.getByRole('timer')).toHaveTextContent('0:02')
  expect(screen.queryAllByRole('listitem')).toEqual([])
  await pass(2)
  requestReply.mockResolvedValueOnce(reply(greeting))
  fireEvent.click(getRetry())
  await pass(0)
  expect(getSent(1)).toEqual([])
  expect(getBubbles()).toEqual([`Priya: ${greeting}`])
})

it('keeps a picked answer saved when telling Priya is refused', async () => {
  await openChat(
    reply(greeting, {
      field: 'gender',
      label: 'Gender',
      inputMethod: 'single_select',
      choices: [{ value: 'woman', label: 'Woman', isExclusive: false }],
    }),
  )
  vi.mocked(saveProfileAnswer).mockResolvedValueOnce({ isSaved: true })
  requestReply.mockRejectedValueOnce(refusal(429, 'rate_limited', 1))
  fireEvent.click(screen.getByRole('button', { name: 'Woman' }))
  await pass(0)
  expect(screen.getByRole('timer')).toBeInTheDocument()
  await pass(1)

  requestReply.mockResolvedValueOnce(reply('Thank you.'))
  fireEvent.click(getRetry())
  await pass(0)
  expect(screen.getByText('Thank you.')).toBeInTheDocument()
  expect(saveProfileAnswer).toHaveBeenCalledOnce()
})

it('stops counting when the chat is left', async () => {
  await openChat()
  await sayAndFail('Hello', refusal(429, 'assistant_cooldown', 900))
  expect(vi.getTimerCount()).toBeGreaterThan(0)
  cleanup()
  expect(vi.getTimerCount()).toBe(0)
})
