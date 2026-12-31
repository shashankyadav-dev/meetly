import { ApiError } from './client'
import { apiRequest } from './index'
import { isRecord, parseChoices } from './parse'

export interface ChatMessage {
  id: string
  sender: 'priya' | 'user'
  text: string
}

export interface Choice {
  /** What the profile stores. */
  value: string
  label: string
  /** Cannot be combined with other choices, such as "None". */
  isExclusive: boolean
}

/** Choices to show above the text input, which stays on. */
export type OptionsRequest = { field: string; label: string } & (
  | { inputMethod: 'single_select'; choices: Choice[] }
  | { inputMethod: 'multi_select'; choices: Choice[]; maxChoices?: number }
)

/** A picker to show in the conversation. Its limits come from the API. */
export type PickerRequest = { field: string; label: string } & (
  | { inputMethod: 'date_picker'; minAge?: number }
  | { inputMethod: 'location_picker'; place?: string }
  | { inputMethod: 'photo_upload'; maxPhotos?: number }
)

/** A bio suggested in the message, for the user to decide on. */
export interface BioReview {
  text: string
  maxLength: number
}

export interface PriyaReply {
  text: string
  picker: PickerRequest | OptionsRequest | null
  bio: BioReview | null
}

// The endpoint refuses more, so only the latest part of a long chat is sent.
const MAX_MESSAGES = 100
const MAX_MESSAGE_LENGTH = 4000
const MAX_TOTAL_LENGTH = 20_000

function selectRecent(history: ChatMessage[]): ChatMessage[] {
  let totalLength = 0
  const firstTooOld = history.findLastIndex(({ text }) => {
    totalLength += Math.min(text.length, MAX_MESSAGE_LENGTH)
    return totalLength > MAX_TOTAL_LENGTH
  })
  return history.slice(firstTooOld + 1).slice(-MAX_MESSAGES)
}

const toOptionalNumber = (value: unknown) =>
  typeof value === 'number' ? value : undefined

export const isOptionsRequest = (
  request: PickerRequest | OptionsRequest,
): request is OptionsRequest =>
  request.inputMethod === 'single_select' ||
  request.inputMethod === 'multi_select'

function parsePicker(data: unknown): PickerRequest | OptionsRequest | null {
  if (data === null) return null
  if (
    isRecord(data) &&
    typeof data.field === 'string' &&
    typeof data.label === 'string' &&
    isRecord(data.validation)
  ) {
    const { field, label, inputMethod, validation } = data
    switch (inputMethod) {
      case 'date_picker':
        return {
          field,
          label,
          inputMethod,
          minAge: toOptionalNumber(validation.minAge),
        }
      case 'location_picker':
        return {
          field,
          label,
          inputMethod,
          place: typeof data.place === 'string' ? data.place : undefined,
        }
      case 'photo_upload':
        return {
          field,
          label,
          inputMethod,
          maxPhotos: toOptionalNumber(validation.maxItems),
        }
      case 'single_select':
        return {
          field,
          label,
          inputMethod,
          choices: parseChoices(validation.choices),
        }
      case 'multi_select':
        return {
          field,
          label,
          inputMethod,
          choices: parseChoices(validation.choices),
          maxChoices: toOptionalNumber(validation.maxItems),
        }
    }
  }
  throw new Error('Unexpected picker in the conversation response')
}

function parseBio(data: unknown): BioReview | null {
  if (data === null) return null
  if (
    isRecord(data) &&
    typeof data.text === 'string' &&
    typeof data.maxLength === 'number'
  ) {
    return { text: data.text, maxLength: data.maxLength }
  }
  throw new Error('Unexpected bio in the conversation response')
}

function parseReply(data: unknown): PriyaReply {
  if (
    isRecord(data) &&
    isRecord(data.message) &&
    typeof data.message.content === 'string'
  ) {
    return {
      text: data.message.content,
      picker: parsePicker(data.picker),
      bio: parseBio(data.bio),
    }
  }
  throw new Error('Unexpected conversation response')
}

/**
 * Asks for Priya's next message. The history must end with a message from the
 * user, or be empty to get her greeting.
 */
export const requestPriyaReply = (
  history: ChatMessage[],
  signal: AbortSignal,
): Promise<PriyaReply> =>
  apiRequest('/conversation', {
    method: 'POST',
    body: {
      messages: selectRecent(history).map(({ sender, text }) => ({
        role: sender === 'user' ? 'user' : 'assistant',
        content: text.slice(0, MAX_MESSAGE_LENGTH),
      })),
    },
    signal,
    parse: parseReply,
  })

export interface ReplyProblem {
  message: string
  /** The message itself was refused, so sending it again cannot help. */
  isBlocked: boolean
  /** Later messages must not bring this one along. */
  isLeftOut: boolean
  /** Asking again before cannot work. 0 if there is nothing to wait for. */
  retryAfterSeconds: number
}

// By the error code of the API. Its own texts are never shown.
const messagesByCode = new Map([
  ['rate_limited', 'You’re sending messages too quickly.'],
  [
    'daily_budget_reached',
    'You’ve reached today’s limit for messages to Priya.',
  ],
  [
    'assistant_cooldown',
    'Priya is taking a short break. She’s here for questions about Meetly and your profile.',
  ],
  ['usage_check_unavailable', 'Priya isn’t available right now.'],
])

// For the other codes, and for responses without one.
const messagesByStatus = new Map([
  [401, 'Your session isn’t accepted. Sign out and in again.'],
  [422, 'Priya can’t reply to that. Try saying it differently.'],
  [503, 'Priya is busy right now.'],
  [504, 'Priya took too long to reply.'],
])

const MAX_WAIT_SECONDS = 24 * 60 * 60

function parseError(body: unknown) {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {}
  const { code, retryAfterSeconds: wait } = error
  const isUsable =
    typeof wait === 'number' && wait > 0 && wait <= MAX_WAIT_SECONDS
  return {
    code: typeof code === 'string' ? code : '',
    retryAfterSeconds: isUsable ? Math.ceil(wait) : 0,
  }
}

export function getReplyProblem(error: unknown): ReplyProblem {
  const status = error instanceof ApiError ? error.status : 0
  const { code, retryAfterSeconds } = parseError(
    error instanceof ApiError ? error.body : null,
  )
  const isBlocked = status === 422
  return {
    message:
      messagesByCode.get(code) ??
      messagesByStatus.get(status) ??
      'Priya couldn’t reply.',
    isBlocked,
    // A cooldown starts with an unrelated message, which would make the next
    // one count as unrelated too.
    isLeftOut: isBlocked || code === 'assistant_cooldown',
    retryAfterSeconds,
  }
}
