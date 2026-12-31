import { describeProblems } from '../lib/describeProblems.ts'
import { DemoProfileModel } from '../models/DemoProfile.ts'
import {
  demoProfileSchema,
  userAnswersSchema,
  type PublicAnswers,
} from '../schemas/discoveredProfile.ts'
import { getAge } from '../schemas/profileAnswer.ts'
import { listCompletedProfiles } from './profile.ts'
import { getActiveRequirements } from './profileRequirements.ts'

// Everything arrives in one response, so it needs a limit. Add pages before
// there are more users than this.
const MAX_USER_PROFILES = 50

export interface DiscoveredProfile {
  id: string
  isDemo: boolean
  firstName: string
  age: number
  location: { name: string; region: string }
  /** Labels, or the user's own words. */
  interests: string[]
  bio: string | null
  /** A stored photo has a photo ID. A demo portrait is part of the frontend. */
  photo: { type: 'stored' | 'demo'; id: string }
}

type FindLabel = (value: string) => string

/** Profiles store the values of choices. The user's own words have no label. */
async function createInterestLabels(): Promise<FindLabel> {
  const requirement = (await getActiveRequirements()).find(
    ({ field }) => field === 'interests',
  )
  const choices =
    requirement?.dataType === 'choices' ? requirement.validation.choices : []
  const labels = new Map(choices.map(({ value, label }) => [value, label]))
  return (value) => labels.get(value) ?? value
}

const toPublicDetails = (
  { firstName, dateOfBirth, location, interests, bio }: PublicAnswers,
  findLabel: FindLabel,
) => ({
  firstName,
  // The age only: a date of birth helps to identify someone.
  age: getAge(dateOfBirth),
  location,
  interests: interests.map(findLabel),
  bio,
})

async function listUserProfiles(
  userId: string,
  findLabel: FindLabel,
): Promise<DiscoveredProfile[]> {
  const profiles = await listCompletedProfiles(userId, MAX_USER_PROFILES)
  return profiles.flatMap(({ id, completed }) => {
    const answers = userAnswersSchema.safeParse(
      Object.fromEntries(completed.map(({ field, value }) => [field, value])),
    )
    if (!answers.success) {
      // Possible once a requirement such as the location is switched off.
      console.warn(
        `Profile ${id} is not in Discover: ${describeProblems(answers.error, 'answers')}`,
      )
      return []
    }
    const { photos, ...details } = answers.data
    return photos.slice(0, 1).map((photoId) => ({
      id,
      isDemo: false,
      ...toPublicDetails(details, findLabel),
      photo: { type: 'stored' as const, id: photoId },
    }))
  })
}

async function listDemoProfiles(
  findLabel: FindLabel,
): Promise<DiscoveredProfile[]> {
  const profiles = await DemoProfileModel.find().sort({ demoId: 1 }).lean()
  return profiles.flatMap((stored) => {
    const profile = demoProfileSchema.safeParse(stored)
    if (!profile.success) {
      console.warn(
        `Demo profile ${stored.demoId} is not in Discover: ${describeProblems(profile.error, 'profile')}`,
      )
      return []
    }
    const { demoId, ...details } = profile.data
    return {
      id: demoId,
      isDemo: true,
      ...toPublicDetails(details, findLabel),
      photo: { type: 'demo' as const, id: demoId },
    }
  })
}

/** Everyone the user can discover: other users first, then demo profiles. */
export async function listDiscoveredProfiles(
  userId: string,
): Promise<DiscoveredProfile[]> {
  const findLabel = await createInterestLabels()
  const [users, demos] = await Promise.all([
    listUserProfiles(userId, findLabel),
    listDemoProfiles(findLabel),
  ])
  return [...users, ...demos]
}
