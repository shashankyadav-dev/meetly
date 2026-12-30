import mongoose from 'mongoose'

/** A section of a knowledge base document, with its embedding for the search. */
const knowledgeChunkSchema = new mongoose.Schema(
  {
    documentId: { type: String, required: true },
    title: { type: String, required: true },
    category: { type: String, required: true },
    section: { type: String, required: true },
    content: { type: String, required: true },
    embedding: { type: [Number], required: true },
    version: { type: String, required: true },
    source: { type: String, required: true },
    /** Only approved chunks are searched. */
    status: { type: String, required: true, enum: ['approved', 'draft'] },
    /** Covers everything that goes into the embedding. */
    contentHash: { type: String, required: true },
  },
  { timestamps: true },
)

knowledgeChunkSchema.index({ documentId: 1, contentHash: 1 }, { unique: true })

export const KnowledgeChunkModel = mongoose.model(
  'KnowledgeChunk',
  knowledgeChunkSchema,
)
