import { expect, it } from 'vitest'
import { ProfileRequirementModel } from '../../src/models/ProfileRequirement.ts'
import { initialRequirements } from '../../src/seeds/profileRequirements.ts'
import {
  addMissingRequirements,
  getActiveRequirements,
} from '../../src/services/profileRequirements.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

useTestDatabase()

const getFields = async () =>
  (await getActiveRequirements()).map(({ field }) => field)

it('starts with the 15 agreed requirements in order', async () => {
  const requirements = await getActiveRequirements()
  expect(
    requirements.map(({ field, isRequired }) => [field, isRequired]),
  ).toEqual([
    ['firstName', true],
    ['dateOfBirth', true],
    ['gender', true],
    ['partnerGenderPreference', true],
    ['location', true],
    ['whyDateNow', true],
    ['relationshipIntention', true],
    ['interests', false],
    ['drinkingAndSmoking', true],
    ['dealBreakers', true],
    ['foodPreference', false],
    ['profession', false],
    ['education', false],
    ['photos', true],
    ['bio', true],
  ])
})

it('follows order and active status set in the database', async () => {
  await ProfileRequirementModel.updateOne(
    { field: 'profession' },
    { displayOrder: 0 },
  )
  await ProfileRequirementModel.updateOne(
    { field: 'firstName' },
    { isActive: false },
  )
  const fields = await getFields()
  expect(fields[0]).toBe('profession')
  expect(fields).not.toContain('firstName')
})

it('seeding again keeps changes made in the database', async () => {
  await ProfileRequirementModel.updateOne(
    { field: 'gender' },
    { label: 'Changed' },
  )
  await ProfileRequirementModel.deleteOne({ field: 'education' })

  expect(await addMissingRequirements(initialRequirements)).toBe(1)
  expect(await ProfileRequirementModel.countDocuments()).toBe(15)
  const gender = await ProfileRequirementModel.findOne({ field: 'gender' })
  expect(gender?.label).toBe('Changed')
})

it('stores each field once', async () => {
  const [requirement] = initialRequirements
  await expect(ProfileRequirementModel.create(requirement)).rejects.toThrow(
    'E11000',
  )
})

it('refuses a requirement that was set up wrongly', async () => {
  await ProfileRequirementModel.updateOne(
    { field: 'gender' },
    { validation: { choices: [] } },
  )
  await expect(getActiveRequirements()).rejects.toThrow(
    /"gender" is set up wrongly: validation.choices/,
  )
})

it('refuses to work without requirements', async () => {
  await ProfileRequirementModel.deleteMany({})
  await expect(getActiveRequirements()).rejects.toThrow('npm run seed')
})
