import { z } from 'zod'
import type { FirebaseConfig } from '../lib/firebase.ts'
import type { GeminiConfig } from '../lib/gemini.ts'

const envSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    FRONTEND_ORIGIN: z
      .url({ protocol: /^https?$/ })
      // Browsers send origins without a path, so a trailing slash never matches.
      .transform((url) => new URL(url).origin),
    MONGODB_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
    FIREBASE_PROJECT_ID: z.string().trim().min(1),
    FIREBASE_STORAGE_BUCKET: z
      .string()
      .regex(/^[a-z0-9][a-z0-9._-]+$/, 'must be a bucket name without gs://'),
    // The rest is read by Google's SDKs themselves, so it only needs checking.
    GOOGLE_APPLICATION_CREDENTIALS: z.string().optional(),
    FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
    FIREBASE_STORAGE_EMULATOR_HOST: z.string().optional(),
    GEMINI_API_KEY: z.string().trim().min(1),
    GEMINI_MODEL: z.string().trim().min(1),
    // An empty value counts as 0, which would let every passage through.
    KNOWLEDGE_MIN_SIMILARITY: z.coerce.number().gt(0).max(1).default(0.58),
  })
  .refine(
    (env) =>
      !env.FIREBASE_AUTH_EMULATOR_HOST ||
      env.FIREBASE_PROJECT_ID.startsWith('demo-'),
    {
      path: ['FIREBASE_AUTH_EMULATOR_HOST'],
      // With an emulator set, the SDK accepts unsigned tokens from anyone.
      message: 'only allowed with a demo- project ID, remove it for real projects',
    },
  )
  .refine(
    (env) =>
      !env.FIREBASE_STORAGE_EMULATOR_HOST ||
      env.FIREBASE_PROJECT_ID.startsWith('demo-'),
    {
      path: ['FIREBASE_STORAGE_EMULATOR_HOST'],
      // Photos of real users would be lost when the emulator stops.
      message: 'only allowed with a demo- project ID, remove it for real projects',
    },
  )

export interface AppEnv {
  port: number
  frontendOrigin: string
  mongodbUri: string
  firebase: FirebaseConfig
  usesAuthEmulator: boolean
  /** Needed to check photos, even with the storage emulator. */
  hasGoogleCredentials: boolean
  gemini: GeminiConfig
  knowledgeMinSimilarity: number
}

/** Validates raw environment values, reporting every problem at once. */
export function parseEnv(source: NodeJS.ProcessEnv): AppEnv {
  const result = envSchema.safeParse(source)
  if (!result.success) {
    // Names and reasons only: values may be secret.
    const problems = result.error.issues.map(
      ({ path, message }) => `  ${path.join('.')}: ${message}`,
    )
    throw new Error(
      `Invalid environment variables. See .env.example.\n${problems.join('\n')}`,
    )
  }

  const { data } = result
  return {
    port: data.PORT,
    frontendOrigin: data.FRONTEND_ORIGIN,
    mongodbUri: data.MONGODB_URI,
    firebase: {
      projectId: data.FIREBASE_PROJECT_ID,
      storageBucket: data.FIREBASE_STORAGE_BUCKET,
    },
    usesAuthEmulator: Boolean(data.FIREBASE_AUTH_EMULATOR_HOST),
    hasGoogleCredentials: Boolean(data.GOOGLE_APPLICATION_CREDENTIALS),
    gemini: { apiKey: data.GEMINI_API_KEY, model: data.GEMINI_MODEL },
    knowledgeMinSimilarity: data.KNOWLEDGE_MIN_SIMILARITY,
  }
}
