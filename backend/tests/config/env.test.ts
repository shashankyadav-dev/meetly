import { expect, it } from 'vitest'
import { parseEnv } from '../../src/config/env.ts'

const valid = {
  FRONTEND_ORIGIN: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/meetly',
  FIREBASE_PROJECT_ID: 'demo-meetly',
  FIREBASE_STORAGE_BUCKET: 'demo-meetly.appspot.com',
  GEMINI_API_KEY: 'key',
  GEMINI_MODEL: 'gemini-test',
}

it('reads valid values and defaults the port', () => {
  expect(parseEnv(valid)).toEqual({
    port: 3000,
    frontendOrigin: 'http://localhost:5173',
    mongodbUri: 'mongodb://127.0.0.1:27017/meetly',
    firebase: {
      projectId: 'demo-meetly',
      storageBucket: 'demo-meetly.appspot.com',
    },
    usesAuthEmulator: false,
    hasGoogleCredentials: false,
    gemini: { apiKey: 'key', model: 'gemini-test' },
    knowledgeMinSimilarity: 0.58,
    allowedTopics: [],
    ai: {
      limits: {
        requestsPerMinute: 20,
        requestsPerDay: 200,
        consecutiveUnrelated: 5,
        unrelatedPerDay: 10,
        cooldownMs: 900_000,
      },
      maxMessageLength: 4000,
      timeoutMs: 30_000,
    },
  })
})

it('allows only known topics beyond Meetly', () => {
  const withTopics = (topics: string) =>
    parseEnv({ ...valid, PRIYA_ALLOWED_TOPICS: topics }).allowedTopics
  expect(withTopics('')).toEqual([])
  expect(withTopics('date_places, dating_advice')).toEqual([
    'date_places',
    'dating_advice',
  ])
  expect(() => withTopics('date_places,java')).toThrow('PRIYA_ALLOWED_TOPICS')
})

it('drops a trailing slash from the frontend origin', () => {
  const env = parseEnv({ ...valid, FRONTEND_ORIGIN: 'https://meetly.example/' })
  expect(env.frontendOrigin).toBe('https://meetly.example')
})

it('reports every missing variable at once', () => {
  expect(() => parseEnv({})).toThrow(
    /FRONTEND_ORIGIN[^]*MONGODB_URI[^]*FIREBASE_PROJECT_ID/,
  )
})

it('allows the auth emulator for demo projects only', () => {
  const emulator = { ...valid, FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }
  expect(parseEnv(emulator).usesAuthEmulator).toBe(true)
  expect(() =>
    parseEnv({ ...emulator, FIREBASE_PROJECT_ID: 'meetly-live' }),
  ).toThrow('FIREBASE_AUTH_EMULATOR_HOST')
})

it('allows the storage emulator for demo projects only', () => {
  const emulator = { ...valid, FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199' }
  expect(parseEnv(emulator).firebase.projectId).toBe('demo-meetly')
  expect(() =>
    parseEnv({ ...emulator, FIREBASE_PROJECT_ID: 'meetly-live' }),
  ).toThrow('FIREBASE_STORAGE_EMULATOR_HOST')
})

it('needs Google credentials even with the storage emulator', () => {
  const emulator = { ...valid, FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199' }
  expect(parseEnv(emulator).hasGoogleCredentials).toBe(false)
  const withKey = { ...emulator, GOOGLE_APPLICATION_CREDENTIALS: '/key.json' }
  expect(parseEnv(withKey).hasGoogleCredentials).toBe(true)
})

it.each([undefined, '', 'gs://bucket', 'bucket/photos'])(
  'refuses the storage bucket %j',
  (bucket) => {
    expect(() =>
      parseEnv({ ...valid, FIREBASE_STORAGE_BUCKET: bucket }),
    ).toThrow('FIREBASE_STORAGE_BUCKET')
  },
)

it.each([undefined, '', ' '])('refuses the Gemini API key %j', (apiKey) => {
  expect(() => parseEnv({ ...valid, GEMINI_API_KEY: apiKey })).toThrow(
    'GEMINI_API_KEY',
  )
})

it('takes a similarity threshold that filters something', () => {
  const parse = (KNOWLEDGE_MIN_SIMILARITY: string) =>
    parseEnv({ ...valid, KNOWLEDGE_MIN_SIMILARITY })
  expect(parse('0.7').knowledgeMinSimilarity).toBe(0.7)
  for (const value of ['', '0', '1.5', 'high']) {
    expect(() => parse(value)).toThrow('KNOWLEDGE_MIN_SIMILARITY')
  }
})

it('never prints the value of an invalid variable', () => {
  const parse = () => parseEnv({ ...valid, MONGODB_URI: 'user:hunter2@host' })
  expect(parse).toThrow('MONGODB_URI')
  expect(parse).not.toThrow('hunter2')
})

it('reads the limits for Priya, and never takes an empty value for zero', () => {
  const { ai } = parseEnv({
    ...valid,
    AI_REQUESTS_PER_MINUTE: '5',
    AI_COOLDOWN_MINUTES: '1',
    AI_TIMEOUT_SECONDS: '10',
  })
  expect(ai).toMatchObject({
    limits: { requestsPerMinute: 5, cooldownMs: 60_000 },
    timeoutMs: 10_000,
  })
  expect(() => parseEnv({ ...valid, AI_REQUESTS_PER_DAY: '' })).toThrow(
    'AI_REQUESTS_PER_DAY',
  )
})
