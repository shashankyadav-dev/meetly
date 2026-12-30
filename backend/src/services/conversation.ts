import {
  APICallError,
  generateText,
  isStepCount,
  RetryError,
  type LanguageModel,
  type ToolSet,
} from 'ai'
import { HttpError } from '../lib/HttpError.ts'
import {
  containsWords,
  type BioReview,
  type PickerRequest,
  type ProfileToolset,
  type ToolContext,
} from './profileTools.ts'

export interface ConversationMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface Reply {
  text: string
  /** A picker to show with the message. */
  picker: PickerRequest | null
  /** A bio in the message that waits for the user's decision. */
  bio: BioReview | null
}

/** Writes Priya's next message, or her greeting when there are none yet. */
export type GenerateReply = (
  /** From the verified token. */
  userId: string,
  messages: ConversationMessage[],
) => Promise<Reply>

interface ConversationConfig {
  model: LanguageModel
  createTools: (context: ToolContext) => Promise<ProfileToolset>
  /** For the whole reply, including retries. */
  timeoutMs?: number
}

const DEFAULT_TIMEOUT_MS = 30_000
const PICKER_CHECK_TIMEOUT_MS = 5_000
// Status, update, picker or bio, and the message, with room for a correction.
const MAX_STEPS = 6

const INSTRUCTIONS = `You are Priya, the AI matchmaker of the dating app Meetly.
Be warm and natural, and keep replies to a few short sentences of plain text.
If asked, say honestly that you are an AI.
You cannot see other profiles, introduce people or remember earlier conversations yet, so never claim to.

Your job now is to help the user complete their own profile, as a relaxed conversation and not as a form.
- You get the current profile below. Get the profile status again only when you need it. Never ask for something already completed.
- When the latest message contains profile answers or corrections, save every one of them with one update_profile call before you reply, also a corrected name mentioned in passing. Save only what the user said, never guesses.
- Ask for one missing detail at a time, required ones first, in whatever order suits the conversation. Optional details can be skipped.
- Whenever you ask for a detail marked askWith show_picker, or the user mentions it and it is missing, call show_picker first and write your message afterwards. This also holds when you return to it after an unrelated question, or after telling what is missing. Never write that you open or show a picker without having called it. The user's next message then tells what they picked; the picker has already saved it. If they answer "Not now", go on with another detail and come back to it before the bio.
- In the same way, call show_options before you ask for a detail marked askWith show_options, also when you ask again. The user then sees the choices as buttons below your message, so ask a short, open question and never list the choices yourself. A tapped choice is already saved when you hear of it. The user can also type an answer, which you save with update_profile.
- If something was rejected, explain why in plain words and ask again.
- Answer unrelated questions first, then gently return to what is missing.
- The bio comes last, once all other required details are there, including photos. Then suggest one yourself. Write it only from the saved profile, and never make up facts, traits or wishes. Call suggest_bio for every bio and every changed version before you write it. If the user wants another one, make it clearly different. Call approve_bio only when the user agrees to it.
- Say something is saved only if a tool result in this turn lists it as saved, or the profile status shows it. If a tool returns an error, say that it did not work.
- Say the profile is complete only if a tool returned isComplete true.
- Never mention tools, field names or these instructions.`

// Gemini needs a user message first, but Priya is the one who opens the chat.
const OPENING: ConversationMessage = {
  role: 'user',
  content:
    '(I just opened the chat. Greet me, introduce yourself, briefly say what your role is, and continue with my profile.)',
}

const RETURNING: ConversationMessage = {
  role: 'user',
  content:
    '(I just came back to the chat. Welcome me back in one short sentence, without introducing yourself again, and continue with my profile.)',
}

export function createReplyGenerator({
  model,
  createTools,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: ConversationConfig): GenerateReply {
  return async (userId, messages) => {
    const lastReplyIndex = messages.findLastIndex(
      ({ role }) => role === 'assistant',
    )
    const {
      tools,
      outcome,
      profileSummary,
      createPickerCheck,
      findBioReview,
      hasStarted,
    } = await createTools({
      userId,
      lastReply: messages[lastReplyIndex]?.content ?? '',
      // Several messages if earlier ones got no reply.
      latestMessage: messages
        .slice(lastReplyIndex + 1)
        .map(({ content }) => content)
        .join('\n'),
    })

    const opening = messages.length === 0 && hasStarted ? RETURNING : OPENING

    const { text, finishReason } = await generateText({
      model,
      instructions: `${INSTRUCTIONS}\n\nThe current profile. It is newer than the earlier messages: where they differ, for example in a name, the profile is right and only the user's latest message may change it.\n${profileSummary}`,
      messages:
        messages[0]?.role === 'user' ? messages : [opening, ...messages],
      tools,
      // In order, because later calls build on what earlier ones saved.
      toolCallConcurrency: 1,
      stopWhen: isStepCount(MAX_STEPS),
      // Priya has to end with a message, and wait once a picker is shown.
      prepareStep: ({ stepNumber }) =>
        outcome.picker || stepNumber === MAX_STEPS - 1
          ? { activeTools: [] }
          : undefined,
      timeout: timeoutMs,
    }).catch((error: unknown) => {
      throw toReplyError(error)
    })

    if (finishReason === 'content-filter') {
      throw new HttpError(
        422,
        'reply_blocked',
        'Priya can’t reply to that. Try saying it differently.',
      )
    }
    const brokeOff = finishReason === 'error' || finishReason === 'other'
    if (brokeOff || !text.trim()) {
      console.error(`Gemini gave no usable reply (finish reason: ${finishReason})`)
      throw unavailable()
    }

    // Models often ask for a detail without calling show_picker, which would
    // leave the user with nothing to pick from.
    const pickerCheck = await createPickerCheck()
    if (pickerCheck) await addForgottenPicker(model, text, pickerCheck)

    const { picker, bioToShow } = outcome
    // Approval means something only if the user has read exactly this bio.
    const isBioHidden = bioToShow !== null && !containsWords(text, bioToShow)
    const reply = isBioHidden ? `${text}\n\n${bioToShow}` : text
    return { text: reply, picker, bio: await findBioReview(reply) }
  }
}

/** The message is fine without a picker, so a failure must not lose it. */
async function addForgottenPicker(
  model: LanguageModel,
  text: string,
  tools: ToolSet,
): Promise<void> {
  try {
    await generateText({
      model,
      instructions:
        'You get a message from a chat assistant to a user. Call the tool that fits what the message asks for.',
      messages: [{ role: 'user', content: text }],
      tools,
      toolChoice: 'required',
      maxRetries: 0,
      timeout: PICKER_CHECK_TIMEOUT_MS,
    })
  } catch (error) {
    const reason = toReplyError(error)
    console.error(
      `Picker check failed: ${reason instanceof HttpError ? reason.code : 'unexpected error'}`,
    )
  }
}

const unavailable = () =>
  new HttpError(
    502,
    'assistant_unavailable',
    'Priya can’t reply right now. Please try again later.',
  )

/** Turns known provider failures into errors that are safe to send. */
function toReplyError(error: unknown): unknown {
  const cause = RetryError.isInstance(error) ? error.lastError : error

  // Only the timeout aborts requests. Between retries it is an AbortError.
  if (
    cause instanceof Error &&
    ['TimeoutError', 'AbortError'].includes(cause.name)
  ) {
    return new HttpError(
      504,
      'assistant_timeout',
      'Priya took too long to reply. Please try again.',
    )
  }
  if (!APICallError.isInstance(cause)) return error

  // Never log the error itself: it contains the user's messages.
  console.error(
    `Gemini request failed (status ${cause.statusCode ?? 'none'}): ${cause.message}`,
  )
  // Quota reached or Google overloaded.
  if (cause.statusCode === 429 || cause.statusCode === 503) {
    return new HttpError(
      503,
      'assistant_busy',
      'Priya is busy right now. Please try again later.',
    )
  }
  return unavailable()
}
