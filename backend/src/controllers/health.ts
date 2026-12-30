import type { RequestHandler } from 'express'
import { getHealth } from '../services/health.ts'

export const showHealth: RequestHandler = (_request, response) => {
  const health = getHealth()
  response.status(health.status === 'ok' ? 200 : 503).json(health)
}
