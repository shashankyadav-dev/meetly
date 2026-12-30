import { parseEnv } from '../config/env.ts'
import { connectDatabase, disconnectDatabase } from '../lib/database.ts'
import { addMissingRequirements } from '../services/profileRequirements.ts'
import { initialRequirements } from './profileRequirements.ts'

await connectDatabase(parseEnv(process.env).mongodbUri)
try {
  const added = await addMissingRequirements(initialRequirements)
  console.log(
    `Added ${added} of ${initialRequirements.length} profile requirements. Existing ones were not changed.`,
  )
} finally {
  await disconnectDatabase()
}
