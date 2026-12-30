import { isDatabaseConnected } from '../lib/database.ts'

export interface Health {
  status: 'ok' | 'unavailable'
  database: 'connected' | 'disconnected'
}

export const getHealth = (): Health =>
  isDatabaseConnected()
    ? { status: 'ok', database: 'connected' }
    : { status: 'unavailable', database: 'disconnected' }
