import mongoose from 'mongoose'

const CONNECT_TIMEOUT_MS = 5000

export async function connectDatabase(uri: string): Promise<void> {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: CONNECT_TIMEOUT_MS })
  // Unique indexes must exist before the first request relies on them.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
}

export const disconnectDatabase = (): Promise<void> => mongoose.disconnect()

/**
 * Throws if there is no connection. Mongoose would otherwise wait 10 seconds for
 * one, which is too long for somebody waiting for a reply.
 */
export function requireDatabase(): void {
  if (!isDatabaseConnected()) throw new Error('No database connection')
}

export const isDatabaseConnected = (): boolean =>
  mongoose.connection.readyState === mongoose.ConnectionStates.connected
