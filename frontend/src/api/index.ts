import { getEnv } from '../config/env'
import { getAuthToken } from '../lib/firebase'
import { createApiClient } from './client'

export const apiRequest = createApiClient({
  baseUrl: getEnv().apiBaseUrl,
  getAuthToken,
})
