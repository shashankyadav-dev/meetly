import type { RequestHandler } from 'express'

export const showCurrentUser: RequestHandler = (_request, response) => {
  response.json(response.locals.user)
}
