import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { chunkDocument } from '../../src/services/knowledgeChunks.ts'

const metadata = (status = 'approved') =>
  `---\ntitle: Test KB\ndocument_id: test-kb\nversion: 1.0\nstatus: ${status}\nsource: tests: all\n---\n`

it('splits by headings and keeps them with their content', () => {
  const chunks = chunkDocument(
    `${metadata()}# Test KB\n\nIntro.\n\n## 7. Photos & more\n\nUpload one.\n\n### Limits\n\nSix at most.\n\n## 8. Safety\n\nBlock people.\n`,
  )
  expect(chunks.map(({ category, section, content }) => [category, section, content])).toEqual([
    ['test-kb', 'Test KB', 'Intro.'],
    ['photos-more', '7. Photos & more', 'Upload one.'],
    ['photos-more', '7. Photos & more > Limits', 'Six at most.'],
    ['safety', '8. Safety', 'Block people.'],
  ])
  expect(chunks[0]).toMatchObject({
    documentId: 'test-kb',
    title: 'Test KB',
    version: '1.0',
    source: 'tests: all',
    status: 'approved',
  })
})

it('splits long sections between paragraphs, never inside a list', () => {
  const list = `**Not yet defined:**\n${'- Something open\n'.repeat(40)}`.trim()
  const chunks = chunkDocument(
    `${metadata()}## Safety\n\n${'Word '.repeat(150)}\n\n${list}\n\nThe end.`,
  )
  expect(chunks.map(({ section }) => section)).toEqual(['Safety', 'Safety'])
  expect(chunks[1]?.content).toBe(`${list}\n\nThe end.`)
})

it('takes no comment in code for a heading', () => {
  const code = '```bash\n# not a heading\n\nnpm test\n```'
  const chunks = chunkDocument(`${metadata()}## Setup\n\n${code}\n`)
  expect(chunks.map(({ content }) => content)).toEqual([code])
})

it.each([
  ['approved', 'approved'],
  ['approved_with_open_items', 'approved'],
  ['draft', 'draft'],
  ['not_approved', 'draft'],
  ['approvedish', 'draft'],
])('treats the status %s as %s', (status, expected) => {
  const [chunk] = chunkDocument(`${metadata(status)}Text.`)
  expect(chunk?.status).toBe(expected)
})

it('refuses documents without metadata', () => {
  expect(() => chunkDocument('## Photos')).toThrow('no metadata')
  expect(() => chunkDocument('---\ntitle: Test\n---\nText')).toThrow('document_id')
})

it('covers every section of the real document', async () => {
  const markdown = await readFile(
    new URL('../../knowledge/meetly-core-kb-v1.md', import.meta.url),
    'utf8',
  )
  const chunks = chunkDocument(markdown)
  const sections = [...markdown.matchAll(/^## (.+)$/gm)].map(([, name]) => name)
  expect([...new Set(chunks.map(({ section }) => section))]).toEqual(sections)
  expect(chunks.every(({ status }) => status === 'approved')).toBe(true)
  const words = (text: string) => text.match(/\S+/g)?.length
  const body = markdown.replace(/^---\n[^]*?\n---\n/, '').replace(/^#.*$/gm, '')
  expect(words(chunks.map(({ content }) => content).join('\n'))).toBe(words(body))
})
