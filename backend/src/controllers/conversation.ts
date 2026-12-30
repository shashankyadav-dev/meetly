import type { RequestHandler } from 'express'
import { z } from 'zod'
import { parseBody } from '../lib/parseBody.ts'
import type { GenerateReply } from '../services/conversation.ts'

const MAX_MESSAGES = 100
const MAX_MESSAGE_LENGTH = 4000

const conversationSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
      }),
    )
    .max(MAX_MESSAGES)
    // Empty when the chat has just been opened.
    .refine((messages) => messages.at(-1)?.role !== 'assistant', {
      message: 'The last message must be from the user',
    }),
})

export const postConversation =
  (generateReply: GenerateReply): RequestHandler =>
  async (request, response) => {
    const { messages } = parseBody(conversationSchema, request)
    const { uid } = response.locals.user
    const { text, picker, bio } = await generateReply(uid, messages)
    response.json({
      message: { role: 'assistant', content: text },
      picker,
      bio,
    })
  }
