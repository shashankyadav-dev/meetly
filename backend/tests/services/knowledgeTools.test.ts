import { MockLanguageModelV4 } from 'ai/test'
import { beforeEach, expect, it, vi } from 'vitest'
import { createReplyGenerator } from '../../src/services/conversation.ts'
import type { SearchKnowledge } from '../../src/services/knowledge.ts'
import { withKnowledgeSearch } from '../../src/services/knowledgeTools.ts'
import { createProfileTools } from '../../src/services/profileTools.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

type Result = Awaited<ReturnType<MockLanguageModelV4['doGenerate']>>
type Step = [toolName: string, input: Record<string, unknown>][] | string

useTestDatabase()
beforeEach(() => {
  vi.restoreAllMocks()
})

const toResult = (step: Step): Result => ({
  content:
    typeof step === 'string'
      ? [{ type: 'text', text: step }]
      : step.map(([toolName, input], index) => ({
          type: 'tool-call',
          toolCallId: `${toolName}-${index}`,
          toolName,
          input: JSON.stringify(input),
        })),
  finishReason: {
    unified: typeof step === 'string' ? 'stop' : 'tool-calls',
    raw: undefined,
  },
  usage: {
    inputTokens: {
      total: 1,
      noCache: 1,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  },
  warnings: [],
})

async function ask(question: string, search: SearchKnowledge, steps: Step[]) {
  const remaining = [...steps]
  const model = new MockLanguageModelV4({
    doGenerate: async () => toResult(remaining.shift() ?? 'Done.'),
  })
  const reply = await createReplyGenerator({
    model,
    createTools: withKnowledgeSearch(createProfileTools, search),
  })('user-1', [{ role: 'user', content: question }])
  // The last call that got tool results is the one that writes the answer.
  const prompt = JSON.stringify(
    model.doGenerateCalls
      .findLast((call) => call.prompt.some(({ role }) => role === 'tool'))
      ?.prompt.filter(({ role }) => role === 'tool'),
  )
  return { reply, model, toolResults: prompt }
}

const SEARCH: Step = [
  ['search_meetly_knowledge', { question: 'Can I message without a match?' }],
]
const RETURN: Step = [
  [
    'pause_onboarding',
    { reason: 'new_question', quote: '', nextField: 'dateOfBirth' },
  ],
]
const match = {
  section: '6. Discovery',
  content: 'Messaging requires a mutual match.',
  similarity: 0.73456,
}

it('answers from the passages, then returns to the profile', async () => {
  const search = vi.fn<SearchKnowledge>(async () => [match])
  const text = 'Only after you both match. When were you born?'
  const { reply, toolResults } = await ask('Can I message anyone?', search, [
    SEARCH,
    RETURN,
    text,
  ])
  expect(search).toHaveBeenCalledExactlyOnceWith('Can I message without a match?')
  expect(toolResults).toContain('Messaging requires a mutual match.')
  expect(toolResults).toContain('Answer only with what these passages say')
  // Scores are internal.
  expect(toolResults).not.toContain('0.73456')
  expect(reply).toMatchObject({ text, picker: { field: 'dateOfBirth' } })
})

it('can still search after the way back is prepared', async () => {
  const search = vi.fn<SearchKnowledge>(async () => [match])
  const { model } = await ask('Can I message anyone?', search, [
    RETURN,
    SEARCH,
    'Only after you both match. When were you born?',
  ])
  expect(model.doGenerateCalls[1]?.tools?.map(({ name }) => name)).toEqual([
    'update_profile',
    'search_meetly_knowledge',
  ])
  expect(search).toHaveBeenCalledOnce()
})

it('tells the model when nothing is documented', async () => {
  const { toolResults } = await ask('Is there a dark mode?', async () => [], [
    SEARCH,
    RETURN,
    'I do not know. When were you born?',
  ])
  expect(toolResults).toContain('"found":false')
  expect(toolResults).toContain('Do not guess')
})

it('survives a failed search without details, and does not call it undocumented', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const failing: SearchKnowledge = async () => {
    throw new Error('quota reached for project 42')
  }
  const { reply, toolResults } = await ask('My secret question', failing, [
    SEARCH,
    'I cannot check that right now.',
    [['no_picker', {}]],
  ])
  expect(reply.text).toBe('I cannot check that right now.')
  expect(toolResults).toContain('cannot check this right now')
  expect(toolResults).not.toMatch(/project 42|"found"/)
  expect(JSON.stringify(log.mock.calls)).toContain('quota reached')
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret|without a match/)
})

it('keeps all other tools, and tells the model when to search', async () => {
  const { model } = await ask('Hi', async () => [], ['Hi!', [['no_picker', {}]]])
  const [call] = model.doGenerateCalls
  expect(call?.tools?.map(({ name }) => name)).toEqual([
    'pause_onboarding',
    'get_profile_status',
    'update_profile',
    'check_profile_completion',
    'show_picker',
    'show_options',
    'suggest_bio',
    'approve_bio',
    'search_meetly_knowledge',
  ])
  const instructions = JSON.stringify(call?.prompt[0])
  expect(instructions).toContain('call search_meetly_knowledge before anything else')
  expect(instructions).toContain('unapproved legal document')
})
