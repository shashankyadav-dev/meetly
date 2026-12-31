import type { RequestHandler } from 'express'
import { z } from 'zod'
import { parseBody } from '../lib/parseBody.ts'
import type { GenerateReply } from '../services/conversation.ts'

const MAX_MESSAGES = 100
const DEFAULT_MAX_MESSAGE_LENGTH = 4000
// Not configurable: a lower limit would refuse what Priya herself has written.
const MAX_REPLY_LENGTH = 4000

const createMessageSchema = <T extends 'user' | 'assistant'>(
  role: T,
  maxLength: number,
) =>
  z.object({
    role: z.literal(role),
    content: z.string().trim().min(1).max(maxLength),
  })

const createConversationSchema = (maxMessageLength: number) =>
  z.object({
    messages: z
      .array(
        z.discriminatedUnion('role', [
          createMessageSchema('user', maxMessageLength),
          createMessageSchema('assistant', MAX_REPLY_LENGTH),
        ]),
      )
      .max(MAX_MESSAGES)
      // Empty when the chat has just been opened.
      .refine((messages) => messages.at(-1)?.role !== 'assistant', {
        message: 'The last message must be from the user',
      }),
  })

export function postConversation(
  generateReply: GenerateReply,
  maxMessageLength = DEFAULT_MAX_MESSAGE_LENGTH,
): RequestHandler {
  const conversationSchema = createConversationSchema(maxMessageLength)
  return async (request, response) => {
    const { messages } = parseBody(conversationSchema, request)
    const { uid } = response.locals.user
    const { text, picker, bio } = await generateReply(uid, messages)
    response.json({
      message: { role: 'assistant', content: text },
      picker,
      bio,
    })
  }
}
