import { vi } from 'vitest'
import { EMBEDDING_DIMENSIONS, type Embedder } from '../../src/lib/gemini.ts'

/** Texts are similar if they share words. Every word gets its own dimension. */
export function createWordEmbedder() {
  const words: string[] = []
  const toEmbedding = (text: string) => {
    const embedding = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0)
    for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) {
      if (!words.includes(word)) words.push(word)
      embedding[words.indexOf(word)] = 1
    }
    return embedding
  }
  return {
    embedDocuments: vi.fn<Embedder['embedDocuments']>(async (texts) =>
      texts.map(toEmbedding),
    ),
    embedQuery: vi.fn<Embedder['embedQuery']>(async (text) => toEmbedding(text)),
  }
}
