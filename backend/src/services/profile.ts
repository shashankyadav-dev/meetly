import type { UpdateQuery } from 'mongoose'
import { describeProblems } from '../lib/describeProblems.ts'
import { HttpError } from '../lib/HttpError.ts'
import { UserProfileModel } from '../models/UserProfile.ts'
import { createAnswerSchema } from '../schemas/profileAnswer.ts'
import type { ProfileRequirement } from '../schemas/profileRequirement.ts'
import { getActiveRequirements } from './profileRequirements.ts'

type RequirementInfo = Omit<ProfileRequirement, 'isActive' | 'displayOrder'>

export interface ProfileStatus {
  /** Whether every requirement is met. */
  isComplete: boolean
  /** Set by completeProfile, null while incomplete. Opens the rest of the app. */
  completedAt: Date | null
  completed: (RequirementInfo & { value: unknown })[]
  /** Includes optional requirements: check `isRequired`. */
  missing: RequirementInfo[]
  /** Answers that no longer fit, because the requirement has changed. */
  invalid: (RequirementInfo & { value: unknown; problem: string })[]
  /** Required fields without a valid answer. */
  missingRequiredFields: string[]
  bio: {
    status: 'missing' | 'suggested' | 'approved'
    text: string | null
    suggestion: string | null
  }
}

export interface ProfileUpdateResult {
  saved: string[]
  rejected: { field: string; problem: string }[]
  status: ProfileStatus
}

type AnswerCheck =
  | { isValid: true; value: unknown }
  | { isValid: false; problem: string }

function checkAnswer(
  requirement: ProfileRequirement,
  value: unknown,
): AnswerCheck {
  const result = createAnswerSchema(requirement).safeParse(value)
  return result.success
    ? { isValid: true, value: result.data }
    : {
        isValid: false,
        problem: describeProblems(result.error, requirement.field),
      }
}

const findProfile = (userId: string) =>
  UserProfileModel.findOne({ firebaseUid: userId }).lean()

type StoredProfile = Awaited<ReturnType<typeof findProfile>>

function evaluateProfile(
  requirements: ProfileRequirement[],
  profile: StoredProfile,
): ProfileStatus {
  const answers = new Map(Object.entries(profile?.answers ?? {}))
  const text = profile?.bio?.text ?? null
  const suggestion = profile?.bio?.suggestion ?? null

  const completed: ProfileStatus['completed'] = []
  const missing: ProfileStatus['missing'] = []
  const invalid: ProfileStatus['invalid'] = []

  for (const requirement of requirements) {
    const { isActive: _isActive, displayOrder: _order, ...info } = requirement
    // A suggestion alone is no answer: the user has not approved it.
    const value =
      requirement.dataType === 'bio' ? text : answers.get(requirement.field)

    if (value === undefined || value === null) {
      missing.push(info)
      continue
    }
    const check = checkAnswer(requirement, value)
    if (check.isValid) completed.push({ ...info, value: check.value })
    else invalid.push({ ...info, value, problem: check.problem })
  }

  const missingRequiredFields = [...missing, ...invalid]
    .filter(({ isRequired }) => isRequired)
    .map(({ field }) => field)

  const isComplete = missingRequiredFields.length === 0
  return {
    isComplete,
    completedAt: isComplete ? (profile?.completedAt ?? null) : null,
    completed,
    missing,
    invalid,
    missingRequiredFields,
    bio: {
      status: text ? 'approved' : suggestion ? 'suggested' : 'missing',
      text,
      suggestion,
    },
  }
}

/** Evaluates the profile and stores the result for database queries. */
async function refreshStatus(
  requirements: ProfileRequirement[],
  profile: StoredProfile,
): Promise<ProfileStatus> {
  const status = evaluateProfile(requirements, profile)
  if (profile) {
    const { isComplete, missingRequiredFields } = status
    await UserProfileModel.updateOne(
      // Matches nothing if the profile has changed since: that change stores
      // its own, newer result.
      { _id: profile._id, revision: profile.revision },
      { $set: { isComplete, missingRequiredFields } },
      { timestamps: false },
    )
  }
  return status
}

/** Changes the profile, creating it if needed, and returns its new status. */
async function saveProfile(
  userId: string,
  requirements: ProfileRequirement[],
  update: UpdateQuery<unknown>,
): Promise<ProfileStatus> {
  const profile = await UserProfileModel.findOneAndUpdate(
    { firebaseUid: userId },
    { ...update, $inc: { revision: 1 } },
    { upsert: true, returnDocument: 'after' },
  ).lean()
  return refreshStatus(requirements, profile)
}

/** What is completed, missing and invalid under the current requirements. */
export async function getProfileStatus(userId: string): Promise<ProfileStatus> {
  const [requirements, profile] = await Promise.all([
    getActiveRequirements(),
    findProfile(userId),
  ])
  return evaluateProfile(requirements, profile)
}

export interface CompletedProfile {
  /** Not the user ID, which must not reach other users. */
  id: string
  completed: ProfileStatus['completed']
}

/** Profiles of everyone else that are complete now, latest first. */
export async function listCompletedProfiles(
  excludedUserId: string,
  limit: number,
): Promise<CompletedProfile[]> {
  const [requirements, profiles] = await Promise.all([
    getActiveRequirements(),
    UserProfileModel.find({
      firebaseUid: { $ne: excludedUserId },
      completedAt: { $ne: null },
    })
      .sort({ completedAt: -1 })
      .limit(limit)
      .lean(),
  ])
  return profiles.flatMap((profile) => {
    // `isComplete` in the database may be older than the requirements.
    const { completedAt, completed } = evaluateProfile(requirements, profile)
    return completedAt ? [{ id: String(profile._id), completed }] : []
  })
}

/** Whether every active required requirement has a valid answer. */
export async function checkProfileCompletion(userId: string): Promise<boolean> {
  const [requirements, profile] = await Promise.all([
    getActiveRequirements(),
    findProfile(userId),
  ])
  return (await refreshStatus(requirements, profile)).isComplete
}

/** Marks a complete profile, unless it has changed since it was checked. */
export async function markProfileCompleted(
  userId: string,
  isStillValid: (status: ProfileStatus) => Promise<boolean>,
): Promise<ProfileStatus> {
  const [requirements, profile] = await Promise.all([
    getActiveRequirements(),
    findProfile(userId),
  ])
  const status = evaluateProfile(requirements, profile)
  if (!profile || !status.isComplete || status.completedAt) return status
  if (!(await isStillValid(status))) return getProfileStatus(userId)

  await UserProfileModel.updateOne(
    { _id: profile._id, revision: profile.revision },
    { $set: { completedAt: new Date() } },
  )
  return getProfileStatus(userId)
}

/**
 * Saves the valid answers and reports the others. `null` removes an answer.
 * Everything that changes answers, including Priya, has to go through here.
 */
export async function updateProfile(
  userId: string,
  updates: Record<string, unknown>,
): Promise<ProfileUpdateResult> {
  const requirements = await getActiveRequirements()
  const requirementsByField = new Map(
    requirements.map((requirement) => [requirement.field, requirement]),
  )
  const changes: Record<string, unknown> = {}
  const removals: Record<string, ''> = {}
  const saved: string[] = []
  const rejected: ProfileUpdateResult['rejected'] = []

  for (const [field, value] of Object.entries(updates)) {
    const requirement = requirementsByField.get(field)
    if (!requirement) {
      rejected.push({ field, problem: `${field}: Unknown field` })
      continue
    }
    if (requirement.dataType === 'bio') {
      rejected.push({ field, problem: `${field}: Needs the user's approval` })
      continue
    }
    if (requirement.dataType === 'photos') {
      // IDs from a client prove nothing: only stored photos may count.
      rejected.push({ field, problem: `${field}: Needs an upload` })
      continue
    }
    if (value === null) {
      removals[`answers.${field}`] = ''
      saved.push(field)
      continue
    }
    const check = checkAnswer(requirement, value)
    if (check.isValid) {
      changes[`answers.${field}`] = check.value
      saved.push(field)
    } else {
      rejected.push({ field, problem: check.problem })
    }
  }

  const status =
    saved.length > 0
      ? await saveProfile(userId, requirements, {
          $set: changes,
          $unset: removals,
        })
      : evaluateProfile(requirements, await findProfile(userId))
  return { saved, rejected, status }
}

function findPhotosRequirement(requirements: ProfileRequirement[]) {
  const requirement = requirements.find(({ dataType }) => dataType === 'photos')
  if (requirement?.dataType !== 'photos') {
    throw new HttpError(
      409,
      'photos_not_available',
      'Profiles have no photos now.',
    )
  }
  return requirement
}

/** Adds a stored photo at the end. Fewer photos than required are kept too. */
export async function addProfilePhoto(
  userId: string,
  photoId: string,
): Promise<ProfileStatus> {
  const requirements = await getActiveRequirements()
  const { field, validation } = findPhotosRequirement(requirements)
  const { maxItems } = validation

  // Separate, because an upsert with a second condition is not safe against
  // simultaneous requests.
  await UserProfileModel.updateOne(
    { firebaseUid: userId },
    { $setOnInsert: { revision: 0 } },
    { upsert: true },
  )
  const profile = await UserProfileModel.findOneAndUpdate(
    {
      firebaseUid: userId,
      [`answers.${field}.${maxItems - 1}`]: { $exists: false },
    },
    { $push: { [`answers.${field}`]: photoId }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  ).lean()
  if (!profile) {
    throw new HttpError(
      409,
      'too_many_photos',
      `A profile can have up to ${maxItems} photos.`,
    )
  }
  return refreshStatus(requirements, profile)
}

/** Whether the photo is part of the user's own profile. */
export async function hasProfilePhoto(
  userId: string,
  photoId: string,
): Promise<boolean> {
  const { field } = findPhotosRequirement(await getActiveRequirements())
  const match = await UserProfileModel.exists({
    firebaseUid: userId,
    [`answers.${field}`]: photoId,
  })
  return match !== null
}

export async function removeProfilePhoto(
  userId: string,
  photoId: string,
): Promise<ProfileStatus> {
  const requirements = await getActiveRequirements()
  const { field } = findPhotosRequirement(requirements)
  return saveProfile(userId, requirements, {
    $pull: { [`answers.${field}`]: photoId },
  })
}

function parseBio(requirements: ProfileRequirement[], text: string): string {
  const requirement = requirements.find(({ dataType }) => dataType === 'bio')
  if (!requirement) {
    throw new HttpError(409, 'bio_not_available', 'Profiles have no bio now.')
  }
  const check = checkAnswer(requirement, text)
  if (!check.isValid) {
    throw new HttpError(400, 'invalid_request', check.problem)
  }
  return String(check.value)
}

/** Stores a generated bio for the user to decide on. An approved bio stays. */
export async function suggestBio(
  userId: string,
  text: string,
): Promise<ProfileStatus> {
  const requirements = await getActiveRequirements()
  return saveProfile(userId, requirements, {
    $set: { 'bio.suggestion': parseBio(requirements, text) },
  })
}

/**
 * Uses the suggested bio. Call only when the user has said yes to it. Pass the
 * text the user has seen, unless it is known to be the current suggestion.
 */
export async function approveBio(
  userId: string,
  seenText?: string,
): Promise<ProfileStatus> {
  const [requirements, profile] = await Promise.all([
    getActiveRequirements(),
    findProfile(userId),
  ])
  const suggestion = profile?.bio?.suggestion
  if (!suggestion) {
    throw new HttpError(409, 'no_bio_suggestion', 'There is no bio to approve.')
  }
  if (seenText !== undefined && seenText !== suggestion) {
    throw new HttpError(
      409,
      'bio_changed',
      'There is a newer suggestion. Look at it first.',
    )
  }
  return saveProfile(userId, requirements, approvedBio(suggestion))
}

/** Saves a bio the user wrote or edited, which needs no further approval. */
export async function saveBio(
  userId: string,
  text: string,
): Promise<ProfileStatus> {
  const requirements = await getActiveRequirements()
  return saveProfile(
    userId,
    requirements,
    approvedBio(parseBio(requirements, text)),
  )
}

const approvedBio = (text: string) => ({
  $set: {
    'bio.text': text,
    'bio.approvedAt': new Date(),
    'bio.suggestion': null,
  },
})
