import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { afterAll, beforeAll, beforeEach } from 'vitest'
import { connectDatabase, disconnectDatabase } from '../../src/lib/database.ts'
import { addMissingRequirements } from '../../src/services/profileRequirements.ts'
import { initialRequirements } from '../../src/seeds/profileRequirements.ts'

const SERVER = process.env.MONGODB_TEST_SERVER ?? 'mongodb://127.0.0.1:27017'

/** Gives a test file its own seeded database, removed again afterwards. */
export function useTestDatabase(): void {
  beforeAll(() => connectDatabase(`${SERVER}/meetly-test-${randomUUID()}`))

  beforeEach(async () => {
    await Promise.all(
      Object.values(mongoose.models).map((model) => model.deleteMany({})),
    )
    await addMissingRequirements(initialRequirements)
  })

  afterAll(async () => {
    await mongoose.connection.dropDatabase()
    await disconnectDatabase()
  })
}
