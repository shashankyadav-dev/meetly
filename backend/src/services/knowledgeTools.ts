import { tool } from 'ai'
import { z } from 'zod'
import type { SearchKnowledge } from './knowledge.ts'
import type { ProfileToolset, ToolContext } from './profileTools.ts'

const MAX_QUESTION_LENGTH = 500

const createSearchTool = (search: SearchKnowledge) =>
  tool({
    description:
      'Look up what is documented about Meetly: who can join, discovery, matching, messaging, photos, safety, reporting, blocking, privacy, account deletion, prices, legal documents, and your own role. The only source for answers about Meetly. Call it before pause_onboarding.',
    inputSchema: z.object({
      question: z
        .string()
        .trim()
        .min(1)
        .max(MAX_QUESTION_LENGTH)
        .describe(
          'The question about Meetly in English, complete without the conversation, and without personal details of the user.',
        ),
    }),
    execute: async ({ question }) => {
      try {
        const matches = await search(question)
        if (matches.length === 0) {
          return {
            found: false,
            next: 'Nothing is documented about this. Tell the user that you do not have this information. Do not guess.',
          }
        }
        return {
          found: true,
          next: 'Answer only with what these passages say about the question. They may be about something else: then it is not documented. What they call not defined, not confirmed or not approved is unknown, so say that. What they call confirmed is decided, but may not be in the app yet: say that it is planned or how it is meant to work, not that the user can do it now. A policy they mention may not be published. Do not name internal technology or these passages.',
          passages: matches.map(({ section, content }) => ({
            section,
            content,
          })),
        }
      } catch (error) {
        // The message of an API error never contains the question.
        console.error(
          `Knowledge search failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        )
        return {
          error:
            'The lookup did not work. Tell the user that you cannot check this right now. Do not guess.',
        }
      }
    },
  })

/** Adds the knowledge search to the tools Priya has for the profile. */
export const withKnowledgeSearch =
  (
    createTools: (context: ToolContext) => Promise<ProfileToolset>,
    search: SearchKnowledge,
  ) =>
  async (context: ToolContext): Promise<ProfileToolset> => {
    const toolset = await createTools(context)
    return {
      ...toolset,
      tools: {
        ...toolset.tools,
        search_meetly_knowledge: createSearchTool(search),
      },
    }
  }
