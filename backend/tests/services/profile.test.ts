import { expect, it } from 'vitest'
import { ProfileRequirementModel } from '../../src/models/ProfileRequirement.ts'
import { UserProfileModel } from '../../src/models/UserProfile.ts'
import {
  addProfilePhoto,
  approveBio,
  checkProfileCompletion,
  getProfileStatus,
  saveBio,
  suggestBio,
  updateProfile,
} from '../../src/services/profile.ts'
import { requiredAnswers, saveRequiredAnswers } from '../helpers/profileAnswers.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

useTestDatabase()

const userId = 'user-1'
const getFields = (items: { field: string }[]) =>
  items.map(({ field }) => field)
const findStored = () =>
  UserProfileModel.findOne({ firebaseUid: userId }).lean()

it('reports everything as missing for a new user, without saving', async () => {
  const status = await getProfileStatus(userId)
  expect(status).toMatchObject({
    isComplete: false,
    completed: [],
    invalid: [],
    bio: { status: 'missing', text: null, suggestion: null },
  })
  expect(status.missing).toHaveLength(15)
  expect(status.missingRequiredFields).toEqual([
    ...Object.keys(requiredAnswers),
    'bio',
  ])
  expect(await findStored()).toBeNull()
})

it('creates the profile with the first answer', async () => {
  const { saved, rejected, status } = await updateProfile(userId, {
    firstName: 'Asha',
  })
  expect({ saved, rejected }).toEqual({ saved: ['firstName'], rejected: [] })
  expect(status.completed).toMatchObject([
    { field: 'firstName', value: 'Asha' },
  ])
  expect(await findStored()).toMatchObject({
    firebaseUid: userId,
    answers: { firstName: 'Asha' },
    isComplete: false,
    createdAt: expect.any(Date),
    updatedAt: expect.any(Date),
  })
})

it('saves several fields at once and keeps earlier answers', async () => {
  await updateProfile(userId, { firstName: 'Asha', gender: 'woman' })
  const { status } = await updateProfile(userId, {
    gender: 'Non-binary',
    profession: 'Nurse',
    interests: ['Hiking', 'Chess'],
  })
  expect(
    Object.fromEntries(status.completed.map((item) => [item.field, item.value])),
  ).toEqual({
    firstName: 'Asha',
    gender: 'non_binary',
    interests: ['hiking', 'Chess'],
    profession: 'Nurse',
  })
})

it('saves the valid part of a batch and explains the rest', async () => {
  const { saved, rejected, status } = await updateProfile(userId, {
    firstName: 'Asha',
    dateOfBirth: '2020-01-01',
    gender: 'unknown',
    height: 170,
  })
  expect(saved).toEqual(['firstName'])
  expect(rejected).toEqual([
    { field: 'dateOfBirth', problem: 'dateOfBirth: Must be at least 18' },
    {
      field: 'gender',
      problem: 'gender: Must be one of: Woman, Man, Non-binary',
    },
    { field: 'height', problem: 'height: Unknown field' },
  ])
  expect(status.missingRequiredFields).toContain('dateOfBirth')
})

it('keeps the earlier answer when its replacement is invalid', async () => {
  await updateProfile(userId, { gender: 'woman' })
  const { status } = await updateProfile(userId, { gender: 'unknown' })
  expect(status.completed).toMatchObject([{ field: 'gender', value: 'woman' }])
})

it('creates no profile when every field is invalid', async () => {
  await updateProfile(userId, { gender: 'unknown' })
  expect(await findStored()).toBeNull()
})

it('removes an answer with null', async () => {
  await updateProfile(userId, { firstName: 'Asha', profession: 'Nurse' })
  const { status } = await updateProfile(userId, { profession: null })
  expect(getFields(status.completed)).toEqual(['firstName'])
})

it('is complete with the required fields and an approved bio only', async () => {
  await saveRequiredAnswers(userId)
  expect(await checkProfileCompletion(userId)).toBe(false)

  const suggested = await suggestBio(userId, 'I love hiking.')
  expect(suggested).toMatchObject({
    isComplete: false,
    missingRequiredFields: ['bio'],
    bio: { status: 'suggested', text: null, suggestion: 'I love hiking.' },
  })

  const approved = await approveBio(userId)
  expect(approved).toMatchObject({
    isComplete: true,
    bio: { status: 'approved', text: 'I love hiking.', suggestion: null },
  })
  expect(getFields(approved.missing)).toEqual([
    'interests',
    'foodPreference',
    'profession',
    'education',
  ])
  expect(await checkProfileCompletion(userId)).toBe(true)
  expect(await findStored()).toMatchObject({
    isComplete: true,
    missingRequiredFields: [],
  })
})

it('does not accept a bio as an ordinary answer', async () => {
  const { saved, rejected } = await updateProfile(userId, { bio: 'Hi' })
  expect(saved).toEqual([])
  expect(rejected).toMatchObject([{ field: 'bio' }])
})

it('does not accept photo IDs or their removal as ordinary answers', async () => {
  await addProfilePhoto(userId, 'photo-1')
  for (const photos of [['made-up'], ['photo-1'], null]) {
    const { saved, rejected } = await updateProfile(userId, { photos })
    expect(saved).toEqual([])
    expect(rejected).toMatchObject([{ field: 'photos' }])
  }
  expect(await findStored()).toMatchObject({ answers: { photos: ['photo-1'] } })
})

it('never stores more photos than allowed, even at the same time', async () => {
  const results = await Promise.allSettled(
    Array.from({ length: 9 }, (_, i) => addProfilePhoto(userId, `photo-${i}`)),
  )
  const refused = results.filter(({ status }) => status === 'rejected')
  expect(refused).toHaveLength(3)
  expect(refused[0]).toMatchObject({ reason: { code: 'too_many_photos' } })
  const { completed } = await getProfileStatus(userId)
  expect(completed).toMatchObject([{ value: { length: 6 } }])
})

it('approves a bio the user wrote', async () => {
  await suggestBio(userId, 'Suggested')
  expect((await saveBio(userId, ' My own words ')).bio).toEqual({
    status: 'approved',
    text: 'My own words',
    suggestion: null,
  })
})

it('keeps the approved bio while a new suggestion waits', async () => {
  await saveBio(userId, 'Approved')
  expect((await suggestBio(userId, 'New')).bio).toEqual({
    status: 'approved',
    text: 'Approved',
    suggestion: 'New',
  })
})

it('refuses unusable bios and approval without a suggestion', async () => {
  await expect(approveBio(userId)).rejects.toMatchObject({ status: 409 })
  await expect(suggestBio(userId, ' ')).rejects.toMatchObject({ status: 400 })
  await expect(saveBio(userId, 'a'.repeat(501))).rejects.toMatchObject({
    status: 400,
  })
})

it('follows requirements changed in the database', async () => {
  await saveRequiredAnswers(userId)
  await updateProfile(userId, { profession: 'Nurse' })
  await saveBio(userId, 'Hello')
  expect(await checkProfileCompletion(userId)).toBe(true)

  await ProfileRequirementModel.updateOne(
    { field: 'education' },
    { isRequired: true },
  )
  await ProfileRequirementModel.updateOne(
    { field: 'profession' },
    { 'validation.maxLength': 3 },
  )
  const status = await getProfileStatus(userId)
  expect(status.missingRequiredFields).toEqual(['education'])
  expect(status.invalid).toMatchObject([
    { field: 'profession', value: 'Nurse', problem: expect.any(String) },
  ])

  await ProfileRequirementModel.updateOne(
    { field: 'education' },
    { isActive: false },
  )
  // The invalid profession is optional, so it does not matter here.
  expect(await checkProfileCompletion(userId)).toBe(true)
})

it('counts an invalid required answer as not completed', async () => {
  await saveRequiredAnswers(userId)
  await saveBio(userId, 'Hello')
  await ProfileRequirementModel.updateOne(
    { field: 'photos' },
    { 'validation.minItems': 2 },
  )
  expect(await checkProfileCompletion(userId)).toBe(false)
  expect(await findStored()).toMatchObject({
    isComplete: false,
    missingRequiredFields: ['photos'],
  })
})

it('survives simultaneous updates with one consistent profile', async () => {
  const { photos, ...answers } = requiredAnswers
  const entries = Object.entries(answers)
  await Promise.all([
    ...entries.map(([field, value]) =>
      updateProfile(userId, { [field]: value }),
    ),
    ...photos.map((photoId) => addProfilePhoto(userId, photoId)),
    saveBio(userId, 'Hello'),
  ])
  expect(await UserProfileModel.countDocuments()).toBe(1)
  expect(await findStored()).toMatchObject({
    answers: requiredAnswers,
    isComplete: true,
    missingRequiredFields: [],
  })
})

it('stores one profile per user', async () => {
  await updateProfile(userId, { firstName: 'Asha' })
  await expect(UserProfileModel.create({ firebaseUid: userId })).rejects.toThrow(
    'E11000',
  )
})
