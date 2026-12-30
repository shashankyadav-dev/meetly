import { createGoogle } from '@ai-sdk/google'
import {
  APICallError,
  wrapLanguageModel,
  type LanguageModel,
  type LanguageModelMiddleware,
} from 'ai'

export interface GeminiConfig {
  apiKey: string
  model: string
}

/**
 * The AI SDK retries reached quotas within seconds, but Gemini's reset after a
 * minute or a day. Failing at once spares the user a pointless wait.
 */
const failFastOnQuota: LanguageModelMiddleware = {
  specificationVersion: 'v4',
  wrapGenerate: async ({ doGenerate }) => {
    try {
      return await doGenerate()
    } catch (error) {
      if (!APICallError.isInstance(error) || error.statusCode !== 429) {
        throw error
      }
      throw new APICallError({
        message: error.message,
        url: error.url,
        requestBodyValues: undefined,
        statusCode: error.statusCode,
        isRetryable: false,
        cause: error,
      })
    }
  },
}

/** The one place that knows which AI provider the app uses. */
export function createGeminiModel({
  apiKey,
  model,
}: GeminiConfig): LanguageModel {
  return wrapLanguageModel({
    model: createGoogle({ apiKey })(model),
    middleware: failFastOnQuota,
  })
}
