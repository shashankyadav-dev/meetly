export interface AppEnv {
  apiBaseUrl: string
  firebase: {
    apiKey: string
    authDomain: string
    projectId: string
    appId: string
  }
  authEmulatorUrl: string | undefined
}

type EnvSource = Pick<
  ImportMetaEnv,
  | 'VITE_API_BASE_URL'
  | 'VITE_FIREBASE_API_KEY'
  | 'VITE_FIREBASE_AUTH_DOMAIN'
  | 'VITE_FIREBASE_PROJECT_ID'
  | 'VITE_FIREBASE_APP_ID'
  | 'VITE_FIREBASE_AUTH_EMULATOR_URL'
>

/** Validates raw environment values, reporting every missing variable at once. */
export function parseEnv(source: EnvSource): AppEnv {
  const missing: string[] = []

  const required = (key: keyof EnvSource): string => {
    const value = source[key]?.trim()
    if (!value) {
      missing.push(key)
      return ''
    }
    return value
  }

  const env: AppEnv = {
    apiBaseUrl: required('VITE_API_BASE_URL').replace(/\/+$/, ''),
    firebase: {
      apiKey: required('VITE_FIREBASE_API_KEY'),
      authDomain: required('VITE_FIREBASE_AUTH_DOMAIN'),
      projectId: required('VITE_FIREBASE_PROJECT_ID'),
      appId: required('VITE_FIREBASE_APP_ID'),
    },
    authEmulatorUrl: source.VITE_FIREBASE_AUTH_EMULATOR_URL?.trim() || undefined,
  }

  if (missing.length > 0) {
    throw new Error(
      `Missing environment variables: ${missing.join(', ')}. See .env.example.`,
    )
  }

  if (env.authEmulatorUrl && !env.firebase.projectId.startsWith('demo-')) {
    throw new Error(
      'VITE_FIREBASE_AUTH_EMULATOR_URL only works with a demo- project ID. Remove it for real projects.',
    )
  }

  return env
}

export const getEnv = (): AppEnv => parseEnv(import.meta.env)
