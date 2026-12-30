import { describe, expect, it } from 'vitest'
import { parseEnv } from '../../src/config/env'

const validEnv = {
  VITE_API_BASE_URL: 'http://localhost:3000/api/',
  VITE_FIREBASE_API_KEY: 'key',
  VITE_FIREBASE_AUTH_DOMAIN: 'example.test',
  VITE_FIREBASE_PROJECT_ID: 'project',
  VITE_FIREBASE_APP_ID: 'app',
}

describe('parseEnv', () => {
  it('maps values and strips the trailing slash from the API URL', () => {
    expect(parseEnv(validEnv)).toEqual({
      apiBaseUrl: 'http://localhost:3000/api',
      firebase: {
        apiKey: 'key',
        authDomain: 'example.test',
        projectId: 'project',
        appId: 'app',
      },
      authEmulatorUrl: undefined,
    })
  })

  it('allows the auth emulator for demo projects only', () => {
    const emulator = {
      ...validEnv,
      VITE_FIREBASE_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
    }
    expect(() => parseEnv(emulator)).toThrow('VITE_FIREBASE_AUTH_EMULATOR_URL')
    expect(
      parseEnv({ ...emulator, VITE_FIREBASE_PROJECT_ID: 'demo-app' }),
    ).toMatchObject({ authEmulatorUrl: 'http://127.0.0.1:9099' })
  })

  it('reports every missing or blank variable', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        VITE_API_BASE_URL: undefined,
        VITE_FIREBASE_APP_ID: ' ',
      }),
    ).toThrow('VITE_API_BASE_URL, VITE_FIREBASE_APP_ID')
  })
})
