import {
  wrapLanguageModel,
  type LanguageModel,
  type LanguageModelMiddleware,
} from 'ai'
import { requireDatabase } from '../lib/database.ts'
import { toUtcDay } from '../lib/utcDay.ts'
import { AiUsageModel } from '../models/AiUsage.ts'

/** What a request to Gemini is for: each is counted on its own. */
export type AiPurpose = 'scope' | 'reply' | 'picker'

interface PurposeUsage {
  requests: number
  inputTokens: number
  cachedInputTokens: number
  outputTokens: number
  withoutUsage: number
}

/** Counts the requests to the provider while one message is answered. */
export interface UsageMeter {
  /** The same model, with every request counted, also retries and failures. */
  measure: (model: LanguageModel, purpose: AiPurpose) => LanguageModel
  usage: Map<AiPurpose, PurposeUsage>
}

export function createUsageMeter(): UsageMeter {
  const usage: UsageMeter['usage'] = new Map()

  const count = (
    purpose: AiPurpose,
    input?: number,
    output?: number,
    cached = 0,
  ) => {
    const sum = usage.get(purpose) ?? {
      requests: 0,
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      withoutUsage: 0,
    }
    // Missing numbers are counted as missing, never estimated.
    const isMissing = input === undefined || output === undefined
    usage.set(purpose, {
      requests: sum.requests + 1,
      inputTokens: sum.inputTokens + (input ?? 0),
      cachedInputTokens: sum.cachedInputTokens + cached,
      outputTokens: sum.outputTokens + (output ?? 0),
      withoutUsage: sum.withoutUsage + (isMissing ? 1 : 0),
    })
  }

  const measure: UsageMeter['measure'] = (model, purpose) => {
    // Only names of models are strings, which this app does not use.
    if (typeof model === 'string') throw new Error('Pass a model, not its name')
    const middleware: LanguageModelMiddleware = {
      specificationVersion: 'v4',
      wrapGenerate: async ({ doGenerate }) => {
        try {
          const result = await doGenerate()
          const { inputTokens, outputTokens } = result.usage
          count(
            purpose,
            inputTokens.total,
            outputTokens.total,
            inputTokens.cacheRead,
          )
          return result
        } catch (error) {
          count(purpose)
          throw error
        }
      },
    }
    return wrapLanguageModel({ model, middleware })
  }

  return { measure, usage }
}

/** Adds to the user's day. The reply matters more, so this never fails. */
export async function saveUsage(
  userId: string,
  { usage }: UsageMeter,
  now = new Date(),
): Promise<void> {
  if (usage.size === 0) return
  const increments = Object.fromEntries(
    [...usage].flatMap(([purpose, sums]) =>
      Object.entries(sums).map(([name, value]) => [`${purpose}.${name}`, value]),
    ),
  )
  try {
    requireDatabase()
    await AiUsageModel.updateOne(
      { userId, day: toUtcDay(now) },
      { $inc: increments, $setOnInsert: { createdAt: now } },
      { upsert: true, setDefaultsOnInsert: false },
    )
  } catch (error) {
    console.error(
      `AI usage could not be saved: ${error instanceof Error ? error.name : 'unknown error'}`,
    )
  }
}
