import { z } from 'zod'
import { describeProblems } from '../lib/describeProblems.ts'

export interface KnowledgeChunk {
  documentId: string
  title: string
  category: string
  /** The headings above the content, such as "7. Photos > Limits". */
  section: string
  content: string
  version: string
  source: string
  status: 'approved' | 'draft'
}

/** Small enough for one topic, large enough to keep lists with their intro. */
const MAX_CHUNK_LENGTH = 1200
// The embedding model cuts off longer texts without an error.
const MAX_BLOCK_LENGTH = 6000

const metadataSchema = z.object({
  title: z.string().min(1),
  document_id: z.string().min(1),
  version: z.string().min(1),
  status: z.string().min(1),
  source: z.string().min(1),
})

function parseMetadata(frontmatter: string) {
  const entries = frontmatter.split('\n').flatMap((line) => {
    const separator = line.indexOf(':')
    return separator < 1
      ? []
      : [[line.slice(0, separator).trim(), line.slice(separator + 1).trim()]]
  })
  const result = metadataSchema.safeParse(Object.fromEntries(entries))
  if (result.success) return result.data
  throw new Error(
    `Knowledge document is set up wrongly: ${describeProblems(result.error, 'metadata')}`,
  )
}

const toSlug = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/^[\d.\s]+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')

/** Joins paragraphs up to the maximum length, never splitting one. */
function joinBlocks(blocks: string[]): string[] {
  const contents: string[] = []
  for (const block of blocks) {
    if (block.length > MAX_BLOCK_LENGTH) {
      throw new Error(
        `Knowledge document has a paragraph of ${block.length} characters. Split it up.`,
      )
    }
    const last = contents.at(-1)
    if (last && last.length + block.length + 2 <= MAX_CHUNK_LENGTH) {
      contents[contents.length - 1] = `${last}\n\n${block}`
    } else {
      contents.push(block)
    }
  }
  return contents
}

/** Splits a Markdown document by its headings, and long sections by paragraph. */
export function chunkDocument(markdown: string): KnowledgeChunk[] {
  const text = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const [frontmatter, metadata] = /^---\n([^]*?)\n---(?:\n|$)/.exec(text) ?? []
  if (frontmatter === undefined || metadata === undefined) {
    throw new Error('Knowledge document has no metadata between --- lines.')
  }
  const { title, document_id, version, status, source } = parseMetadata(metadata)
  const shared = {
    documentId: document_id,
    title,
    version,
    source,
    // Anything unknown counts as a draft, which is never searched.
    status: /^approved(?![a-z])/.test(status)
      ? ('approved' as const)
      : ('draft' as const),
  }

  const chunks: KnowledgeChunk[] = []
  // From level 2 on. Level 1 repeats the title.
  let headings: string[] = []
  let blocks: string[] = []
  let block: string[] = []
  let isCode = false

  const endBlock = () => {
    const content = block.join('\n').trim()
    if (content) blocks.push(content)
    block = []
  }
  const endSection = () => {
    endBlock()
    const path = headings.filter(Boolean)
    for (const content of joinBlocks(blocks)) {
      chunks.push({
        ...shared,
        category: toSlug(path[0] ?? title),
        section: path.join(' > ') || title,
        content,
      })
    }
    blocks = []
  }

  for (const line of text.slice(frontmatter.length).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) isCode = !isCode
    const [, marks, heading] =
      (!isCode && /^(#{1,6})\s+(.+?)\s*#*$/.exec(line)) || []
    if (marks !== undefined && heading !== undefined) {
      endSection()
      const depth = marks.length - 2
      headings = depth < 0 ? [] : headings.slice(0, depth)
      if (depth >= 0) headings[depth] = heading
    } else if (!isCode && line.trim() === '') {
      endBlock()
    } else {
      block.push(line)
    }
  }
  endSection()
  return chunks
}
