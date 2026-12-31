import { MockLanguageModelV4 } from 'ai/test'

export type ModelResult = Awaited<ReturnType<MockLanguageModelV4['doGenerate']>>
export type Call = [toolName: string, input: Record<string, unknown>]
/** One model step: tool calls, or the text that ends the reply. */
export type Step = Call[] | string

export const toResult = (step: Step): ModelResult => ({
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

/** Answers with the given steps in order. */
export function createScriptedModel(steps: Step[]): MockLanguageModelV4 {
  const remaining = [...steps]
  return new MockLanguageModelV4({
    doGenerate: async () => toResult(remaining.shift() ?? 'Done.'),
  })
}
