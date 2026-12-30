import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    // Without this, CSS imports are empty and tokens.test.ts cannot read them.
    css: true,
    // Fixed values, so tests never depend on a developer's .env.local.
    env: {
      VITE_API_BASE_URL: 'http://api.test',
      VITE_FIREBASE_API_KEY: 'test-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'auth.test',
      VITE_FIREBASE_PROJECT_ID: 'demo-test',
      VITE_FIREBASE_APP_ID: 'test-app',
      VITE_FIREBASE_AUTH_EMULATOR_URL: '',
    },
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: './tests/setup.ts',
  },
})
