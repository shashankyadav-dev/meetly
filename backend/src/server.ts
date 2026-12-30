import { once } from 'node:events'
import { createApp } from './app.ts'
import { parseEnv } from './config/env.ts'
import { connectDatabase, disconnectDatabase } from './lib/database.ts'
import { createFirebaseApp, createTokenVerifier } from './lib/firebase.ts'
import { createGeminiEmbedder, createGeminiModel } from './lib/gemini.ts'
import { findPlaces } from './lib/places.ts'
import { createPhotoStorage } from './lib/photoStorage.ts'
import { createPhotoRater } from './lib/vision.ts'
import { createReplyGenerator } from './services/conversation.ts'
import { createKnowledgeSearch } from './services/knowledge.ts'
import { withKnowledgeSearch } from './services/knowledgeTools.ts'
import { createProfileTools } from './services/profileTools.ts'

async function start(): Promise<void> {
  const env = parseEnv(process.env)
  if (env.usesAuthEmulator) {
    console.warn('Using the Firebase Auth emulator: sign-ins are not secure.')
  }
  if (!env.hasGoogleCredentials) {
    console.warn(
      'GOOGLE_APPLICATION_CREDENTIALS is not set: photos need the Google Cloud login of this machine.',
    )
  }
  const searchKnowledge = createKnowledgeSearch({
    embedder: createGeminiEmbedder(env.gemini),
    minSimilarity: env.knowledgeMinSimilarity,
  })
  const firebaseApp = createFirebaseApp(env.firebase)
  const app = createApp({
    frontendOrigin: env.frontendOrigin,
    verifyToken: createTokenVerifier(firebaseApp),
    photoStorage: createPhotoStorage(firebaseApp),
    ratePhoto: createPhotoRater(),
    generateReply: createReplyGenerator({
      model: createGeminiModel(env.gemini),
      createTools: withKnowledgeSearch(
        (context) => createProfileTools(context, findPlaces),
        searchKnowledge,
      ),
    }),
  })

  await connectDatabase(env.mongodbUri)

  const server = app.listen(env.port)
  // Rejects if the port is taken.
  await once(server, 'listening')
  console.log(`Meetly API listening on http://localhost:${env.port}/api`)

  const stop = () => {
    // Lets requests in progress finish before the database goes away.
    server.close(() => {
      disconnectDatabase().catch(fail)
    })
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}

function fail(error: unknown): void {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

start().catch(fail)
