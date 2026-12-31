import { HttpError } from './HttpError.ts'

/** Gemini's safety filter refused the message or the reply. */
export const replyBlocked = () =>
  new HttpError(
    422,
    'reply_blocked',
    'Priya can’t reply to that. Try saying it differently.',
  )
