import { expect, it } from 'vitest'
import { EMBEDDING_DIMENSIONS } from '../../src/lib/gemini.ts'
import { KnowledgeChunkModel } from '../../src/models/KnowledgeChunk.ts'
import {
  createKnowledgeSearch,
  ingestKnowledge,
} from '../../src/services/knowledge.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'
import { createWordEmbedder } from '../helpers/wordEmbedder.ts'

useTestDatabase()

const createDocument = (
  body: string,
  { id = 'kb', version = '1.0', status = 'approved' } = {},
) =>
  `---\ntitle: KB\ndocument_id: ${id}\nversion: ${version}\nstatus: ${status}\nsource: tests\n---\n${body}`
const PHOTOS = '## Photos\n\nPhotos are checked before anyone sees them.\n\n'
const DELETION = '## Deletion\n\nDeleting an account ends access immediately.\n\n'
const MATCHES = '## Matches\n\nMessages need a mutual match.\n\n'

const vector = (...values: number[]) => [
  ...values,
  ...Array.from({ length: EMBEDDING_DIMENSIONS - values.length }, () => 0),
]
const getSections = async () =>
  (await KnowledgeChunkModel.find().sort({ section: 1 }).lean()).map(
    ({ section }) => section,
  )

it('stores every chunk with its embedding and origin', async () => {
  const result = await ingestKnowledge(
    [createDocument(PHOTOS + DELETION)],
    createWordEmbedder(),
  )
  expect(result).toEqual({ documents: 1, embedded: 2, unchanged: 0, removed: 0 })
  const chunk = await KnowledgeChunkModel.findOne({ section: 'Photos' }).lean()
  expect(chunk).toMatchObject({
    documentId: 'kb',
    title: 'KB',
    category: 'photos',
    content: 'Photos are checked before anyone sees them.',
    version: '1.0',
    source: 'tests',
    status: 'approved',
    contentHash: expect.stringMatching(/^[0-9a-f]{64}$/),
  })
  expect(chunk?.embedding).toHaveLength(EMBEDDING_DIMENSIONS)
})

it('changes nothing and embeds nothing when run again', async () => {
  const embedder = createWordEmbedder()
  const documents = [createDocument(PHOTOS + DELETION)]
  await ingestKnowledge(documents, embedder)
  const ids = (await KnowledgeChunkModel.find().lean()).map(({ _id }) => String(_id))

  const again = await ingestKnowledge(documents, embedder)
  expect(again).toEqual({ documents: 1, embedded: 0, unchanged: 2, removed: 0 })
  expect(embedder.embedDocuments).toHaveBeenCalledOnce()
  expect(
    (await KnowledgeChunkModel.find().lean()).map(({ _id }) => String(_id)),
  ).toEqual(ids)
})

it('embeds only what is new, removes what is gone, and updates metadata', async () => {
  const embedder = createWordEmbedder()
  await ingestKnowledge([createDocument(PHOTOS + DELETION)], embedder)
  const result = await ingestKnowledge(
    [createDocument(PHOTOS + MATCHES, { version: '2.0', status: 'draft' })],
    embedder,
  )
  expect(result).toEqual({ documents: 1, embedded: 1, unchanged: 1, removed: 1 })
  expect(await getSections()).toEqual(['Matches', 'Photos'])
  expect(
    await KnowledgeChunkModel.countDocuments({ version: '2.0', status: 'draft' }),
  ).toBe(2)
})

it('keeps the stored knowledge when embedding fails or returns nonsense', async () => {
  const embedder = createWordEmbedder()
  await ingestKnowledge([createDocument(PHOTOS)], embedder)
  const next = [createDocument(MATCHES)]

  embedder.embedDocuments.mockRejectedValueOnce(new Error('quota'))
  await expect(ingestKnowledge(next, embedder)).rejects.toThrow('quota')
  embedder.embedDocuments.mockResolvedValueOnce([[1, 2, 3]])
  await expect(ingestKnowledge(next, embedder)).rejects.toThrow('3 values, expected 768')
  embedder.embedDocuments.mockResolvedValueOnce([vector(Number.NaN)])
  await expect(ingestKnowledge(next, embedder)).rejects.toThrow('unusable')
  embedder.embedDocuments.mockResolvedValueOnce([])
  await expect(ingestKnowledge(next, embedder)).rejects.toThrow('different number')
  expect(await getSections()).toEqual(['Photos'])
})

it('never empties the knowledge base, and refuses a repeated document ID', async () => {
  const embedder = createWordEmbedder()
  await ingestKnowledge([createDocument(PHOTOS)], embedder)
  await expect(ingestKnowledge([], embedder)).rejects.toThrow('missing or empty')
  await expect(ingestKnowledge([createDocument('')], embedder)).rejects.toThrow(
    'missing or empty',
  )
  await expect(
    ingestKnowledge([createDocument(PHOTOS), createDocument(MATCHES)], embedder),
  ).rejects.toThrow('same document_id')
  expect(await getSections()).toEqual(['Photos'])
})

it('ranks by cosine similarity, whatever the length of the vectors', async () => {
  const embedder = createWordEmbedder()
  embedder.embedDocuments.mockResolvedValueOnce([
    vector(100, 100),
    vector(0.1, 0.01),
    vector(0, 1),
  ])
  await ingestKnowledge([createDocument(PHOTOS + DELETION + MATCHES)], embedder)
  embedder.embedQuery.mockResolvedValue(vector(1, 0))

  const search = createKnowledgeSearch({ embedder, minSimilarity: 0.5 })
  const matches = await search('Anything')
  // The third is at a right angle, and so below the threshold.
  expect(matches.map(({ section }) => section)).toEqual(['Deletion', 'Photos'])
  expect(matches[0]?.similarity).toBeCloseTo(0.995, 3)
  expect(matches[1]?.similarity).toBeCloseTo(0.707, 3)
  // Nothing about embeddings leaves the service.
  expect(Object.keys(matches[0] ?? {})).toEqual(['section', 'content', 'similarity'])

  const strict = createKnowledgeSearch({ embedder, minSimilarity: 0.8 })
  expect(await strict('Anything')).toHaveLength(1)
})

it('returns the five best passages at most', async () => {
  const embedder = createWordEmbedder()
  const body = Array.from(
    { length: 8 },
    (_, index) => `## Part ${index}\n\nMeetly text.\n\n`,
  ).join('')
  embedder.embedDocuments.mockResolvedValueOnce(
    Array.from({ length: 8 }, (_, index) => vector(1, index / 10)),
  )
  await ingestKnowledge([createDocument(body)], embedder)
  embedder.embedQuery.mockResolvedValueOnce(vector(1, 0))
  const search = createKnowledgeSearch({ embedder, minSimilarity: 0.1 })
  expect((await search('Meetly?')).map(({ section }) => section)).toEqual([
    'Part 0',
    'Part 1',
    'Part 2',
    'Part 3',
    'Part 4',
  ])
})

it('finds the passage about a question, and nothing for an unrelated one', async () => {
  const embedder = createWordEmbedder()
  await ingestKnowledge([createDocument(PHOTOS + DELETION + MATCHES)], embedder)
  const search = createKnowledgeSearch({ embedder, minSimilarity: 0.3 })
  expect((await search('deleting my account'))[0]?.section).toBe('Deletion')
  expect((await search('are messages possible without a mutual match'))[0]?.section).toBe('Matches')
  expect(await search('cook pasta')).toEqual([])
})

it('never searches drafts', async () => {
  const embedder = createWordEmbedder()
  await ingestKnowledge(
    [
      createDocument(PHOTOS),
      createDocument('## Terms\n\nUsers waive all rights.', {
        id: 'terms',
        status: 'draft',
      }),
    ],
    embedder,
  )
  const search = createKnowledgeSearch({ embedder, minSimilarity: 0.1 })
  expect(await search('users waive all rights terms')).toEqual([])
})

it('fails instead of answering from a missing or broken knowledge base', async () => {
  const embedder = createWordEmbedder()
  const search = createKnowledgeSearch({ embedder, minSimilarity: 0.1 })
  await expect(search('Photos?')).rejects.toThrow('npm run kb:ingest')

  await ingestKnowledge([createDocument(PHOTOS)], embedder)
  embedder.embedQuery.mockResolvedValueOnce([1, 2])
  await expect(search('Photos?')).rejects.toThrow('2 values, expected 768')

  await KnowledgeChunkModel.updateOne({}, { $set: { embedding: [1, 2] } })
  await expect(search('Photos?')).rejects.toThrow('2 values, expected 768')
  // Ingesting again repairs it.
  await ingestKnowledge([createDocument(PHOTOS)], embedder)
  expect(await search('Photos?')).toHaveLength(1)
})
