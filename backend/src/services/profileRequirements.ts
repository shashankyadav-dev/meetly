import { describeProblems } from '../lib/describeProblems.ts'
import { ProfileRequirementModel } from '../models/ProfileRequirement.ts'
import {
  profileRequirementSchema,
  type ProfileRequirement,
  type ProfileRequirementInput,
} from '../schemas/profileRequirement.ts'

function parseRequirement(data: { field?: unknown }): ProfileRequirement {
  const result = profileRequirementSchema.safeParse(data)
  if (result.success) return result.data
  // Skipping it could let profiles count as complete without it.
  throw new Error(
    `Profile requirement "${String(data.field)}" is set up wrongly: ${describeProblems(result.error, 'requirement')}`,
  )
}

/** Active requirements in display order. */
export async function getActiveRequirements(): Promise<ProfileRequirement[]> {
  const documents = await ProfileRequirementModel.find({ isActive: true })
    .sort({ displayOrder: 1, field: 1 })
    .lean()
  if (documents.length === 0) {
    // Otherwise every profile would count as complete.
    throw new Error('No active profile requirements. Run "npm run seed".')
  }
  return documents.map(parseRequirement)
}

/** Adds requirements that do not exist yet. Existing ones stay as they are. */
export async function addMissingRequirements(
  requirements: ProfileRequirementInput[],
): Promise<number> {
  const result = await ProfileRequirementModel.bulkWrite(
    requirements.map(parseRequirement).map((requirement) => ({
      updateOne: {
        filter: { field: requirement.field },
        update: { $setOnInsert: requirement },
        upsert: true,
      },
    })),
  )
  return result.upsertedCount
}
