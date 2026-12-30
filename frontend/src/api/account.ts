import { apiRequest } from './index'

export interface Account {
  uid: string
  email: string | null
}

function parseAccount(data: unknown): Account {
  if (
    typeof data === 'object' &&
    data !== null &&
    'uid' in data &&
    typeof data.uid === 'string' &&
    'email' in data &&
    (typeof data.email === 'string' || data.email === null)
  ) {
    return { uid: data.uid, email: data.email }
  }
  throw new Error('Unexpected account response')
}

/** The account our backend recognises from the current session. */
export const fetchAccount = (signal: AbortSignal): Promise<Account> =>
  apiRequest('/me', { signal, parse: parseAccount })
