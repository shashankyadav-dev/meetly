import { readdir, readFile } from 'node:fs/promises'
import { parseEnv } from '../config/env.ts'
import { connectDatabase, disconnectDatabase } from '../lib/database.ts'
import { createGeminiEmbedder } from '../lib/gemini.ts'
import { ingestKnowledge } from '../services/knowledge.ts'

const FOLDER = new URL('../../knowledge/', import.meta.url)

const env = parseEnv(process.env)
const fileNames = (await readdir(FOLDER)).filter((name) => name.endsWith('.md'))
const documents = await Promise.all(
  fileNames.map((name) => readFile(new URL(name, FOLDER), 'utf8')),
)

await connectDatabase(env.mongodbUri)
try {
  const { embedded, unchanged, removed } = await ingestKnowledge(
    documents,
    createGeminiEmbedder(env.gemini),
  )
  console.log(
    `Knowledge base is up to date with ${fileNames.join(', ')}: ${embedded} passages embedded, ${unchanged} unchanged, ${removed} removed.`,
  )
} finally {
  await disconnectDatabase()
}
