import { createHash } from 'node:crypto'
import { cosineSimilarity } from 'ai'
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  type Embedder,
} from '../lib/gemini.ts'
import { KnowledgeChunkModel } from '../models/KnowledgeChunk.ts'
import { chunkDocument, type KnowledgeChunk } from './knowledgeChunks.ts'

const MAX_MATCHES = 5

export interface KnowledgeMatch {
  section: string
  content: string
  /** Cosine similarity to the question, at most 1. */
  similarity: number
}

/** Finds the passages that may answer a question, best first. */
export type SearchKnowledge = (question: string) => Promise<KnowledgeMatch[]>

export interface IngestResult {
  documents: number
  embedded: number
  unchanged: number
  removed: number
}

const isUsable = (embedding: readonly number[]) =>
  embedding.length === EMBEDDING_DIMENSIONS && embedding.every(Number.isFinite)

function checkEmbedding(embedding: readonly number[]): void {
  if (!isUsable(embedding)) {
    throw new Error(
      `Embedding is unusable: ${embedding.length} values, expected ${EMBEDDING_DIMENSIONS} finite ones.`,
    )
  }
}

/** With the headings, because a passage often makes no sense without them. */
const toEmbeddedText = ({ title, section, content }: KnowledgeChunk) =>
  `${title}\n${section}\n\n${content}`

const hashChunk = (chunk: KnowledgeChunk) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        EMBEDDING_MODEL,
        EMBEDDING_DIMENSIONS,
        toEmbeddedText(chunk),
      ]),
    )
    .digest('hex')

/**
 * Makes the stored knowledge match these documents. Only new or changed text is
 * embedded, and nothing is written unless all of that succeeds.
 */
export async function ingestKnowledge(
  documents: string[],
  embedder: Embedder,
): Promise<IngestResult> {
  const chunksByDocument = documents.map(chunkDocument)
  if (chunksByDocument.length === 0 || chunksByDocument.some(({ length }) => !length)) {
    // Would otherwise empty the knowledge base.
    throw new Error('A knowledge document is missing or empty.')
  }
  const documentIds = chunksByDocument.flatMap(([first]) => first?.documentId ?? [])
  if (new Set(documentIds).size !== documentIds.length) {
    throw new Error('Two knowledge documents have the same document_id.')
  }

  const chunks = new Map(
    chunksByDocument
      .flat()
      .map((chunk) => [`${chunk.documentId} ${hashChunk(chunk)}`, chunk]),
  )
  const stored = await KnowledgeChunkModel.find()
    .select('documentId contentHash embedding')
    .lean()
  const toKey = (chunk: (typeof stored)[number]) =>
    `${chunk.documentId} ${chunk.contentHash}`
  const usableKeys = new Set(
    stored.filter(({ embedding }) => isUsable(embedding)).map(toKey),
  )
  const missing = [...chunks].filter(([key]) => !usableKeys.has(key))

  const embeddings =
    missing.length > 0
      ? await embedder.embedDocuments(
          missing.map(([, chunk]) => toEmbeddedText(chunk)),
        )
      : []
  if (embeddings.length !== missing.length) {
    throw new Error('Got a different number of embeddings than texts.')
  }
  embeddings.forEach(checkEmbedding)
  const embeddingsByKey = new Map(
    missing.map(([key], index) => [key, embeddings[index]]),
  )

  await KnowledgeChunkModel.bulkWrite(
    [...chunks].map(([key, chunk]) => {
      const embedding = embeddingsByKey.get(key)
      return {
        updateOne: {
          filter: { documentId: chunk.documentId, contentHash: hashChunk(chunk) },
          // The status or version can change while the text stays the same.
          update: { $set: { ...chunk, ...(embedding && { embedding }) } },
          upsert: true,
        },
      }
    }),
  )
  const { deletedCount } = await KnowledgeChunkModel.deleteMany({
    _id: {
      $in: stored.filter((item) => !chunks.has(toKey(item))).map(({ _id }) => _id),
    },
  })

  return {
    documents: documents.length,
    embedded: missing.length,
    unchanged: chunks.size - missing.length,
    removed: deletedCount,
  }
}

/** Compares in memory, which is fast enough for a few thousand passages. */
export const createKnowledgeSearch =
  ({
    embedder,
    minSimilarity,
  }: {
    embedder: Embedder
    /** Passages below it count as unrelated. */
    minSimilarity: number
  }): SearchKnowledge =>
  async (question) => {
    const chunks = await KnowledgeChunkModel.find({ status: 'approved' })
      .select('section content embedding')
      .lean()
    if (chunks.length === 0) {
      // Not the same as a question the knowledge base cannot answer.
      throw new Error('The knowledge base is empty. Run "npm run kb:ingest".')
    }

    const embedding = await embedder.embedQuery(question)
    checkEmbedding(embedding)
    return chunks
      .map((chunk) => {
        checkEmbedding(chunk.embedding)
        return {
          section: chunk.section,
          content: chunk.content,
          similarity: cosineSimilarity(embedding, chunk.embedding),
        }
      })
      .filter(({ similarity }) => similarity >= minSimilarity)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, MAX_MATCHES)
  }
