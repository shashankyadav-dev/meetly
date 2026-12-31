import cors from 'cors'
import express, { type Express } from 'express'
import helmet from 'helmet'
import { errorHandler, notFound } from './middleware/errorHandler.ts'
import { createApiRouter, type ApiDependencies } from './routes/index.ts'

interface AppConfig extends ApiDependencies {
  frontendOrigin: string
}

export function createApp({
  frontendOrigin,
  ...dependencies
}: AppConfig): Express {
  const app = express()

  app.use(helmet())
  app.use(cors({ origin: frontendOrigin, exposedHeaders: ['Retry-After'] }))
  app.use(express.json())

  app.use('/api', createApiRouter(dependencies))

  app.use(notFound)
  app.use(errorHandler)

  return app
}
