import type { RequestHandler } from 'express'
import { listDiscoveredProfiles } from '../services/discovery.ts'

export const showDiscovery: RequestHandler = async (_request, response) => {
  response.json({
    profiles: await listDiscoveredProfiles(response.locals.user.uid),
  })
}
