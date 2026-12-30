import { createGoogle, type GoogleEmbeddingModelOptions } from '@ai-sdk/google'
import {
  APICallError,
  embed,
  embedMany,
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

// Fixed rather than settings: other values make all stored embeddings useless.
export const EMBEDDING_MODEL = 'gemini-embedding-001'
export const EMBEDDING_DIMENSIONS = 768
// Priya waits for this in the middle of a reply.
const QUERY_TIMEOUT_MS = 5_000

/** Turns text into vectors whose distance tells how related the texts are. */
export interface Embedder {
  embedDocuments: (texts: string[]) => Promise<number[][]>
  embedQuery: (text: string) => Promise<number[]>
}

export function createGeminiEmbedder({
  apiKey,
}: Pick<GeminiConfig, 'apiKey'>): Embedder {
  const model = createGoogle({ apiKey }).embedding(EMBEDDING_MODEL)
  // Google embeds questions differently, so that they end up near their answers.
  const optionsFor = (
    taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY',
  ): { google: GoogleEmbeddingModelOptions } => ({
    google: { taskType, outputDimensionality: EMBEDDING_DIMENSIONS },
  })

  return {
    embedDocuments: async (texts) => {
      const { embeddings } = await embedMany({
        model,
        values: texts,
        providerOptions: optionsFor('RETRIEVAL_DOCUMENT'),
      })
      return embeddings
    },
    embedQuery: async (text) => {
      const { embedding } = await embed({
        model,
        value: text,
        providerOptions: optionsFor('RETRIEVAL_QUERY'),
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(QUERY_TIMEOUT_MS),
      })
      return embedding
    },
  }
}
