import { z } from 'zod'
import type { ProfileRequirement } from './profileRequirement.ts'

type RequirementOf<T extends ProfileRequirement['dataType']> = Extract<
  ProfileRequirement,
  { dataType: T }
>
type ChoiceRules = RequirementOf<'choice'>['validation']

const textSchema = (maxLength: number) =>
  z.string().trim().min(1).max(maxLength)

/** Whole years since an ISO date, by the UTC calendar. */
export function getAge(isoDate: string): number {
  const today = new Date().toISOString().slice(0, 10)
  const years = Number(today.slice(0, 4)) - Number(isoDate.slice(0, 4))
  const hadBirthday = today.slice(5) >= isoDate.slice(5)
  return hadBirthday ? years : years - 1
}

/** Whether an ISO date of birth is valid, but too recent. */
export const isTooYoung = (date: string, minAge: number): boolean =>
  z.iso.date().safeParse(date).success && getAge(date) < minAge

const dateOfBirthSchema = ({
  minAge,
  maxAge,
}: RequirementOf<'date_of_birth'>['validation']) =>
  z.iso
    .date()
    .refine((date) => getAge(date) >= minAge, `Must be at least ${minAge}`)
    .refine((date) => getAge(date) <= maxAge, `Must be at most ${maxAge}`)

const choiceSchema = ({ choices, allowCustom, maxLength }: ChoiceRules) =>
  textSchema(maxLength).transform((text, context) => {
    // People and Priya write labels, in any case. Profiles store values.
    const wanted = text.toLowerCase()
    const match = choices.find(({ value, label }) =>
      [value, label].some((name) => name.toLowerCase() === wanted),
    )
    if (match) return match.value
    if (allowCustom) return text

    const labels = choices.map(({ label }) => label).join(', ')
    context.addIssue({ code: 'custom', message: `Must be one of: ${labels}` })
    return z.NEVER
  })

function choicesSchema(rules: RequirementOf<'choices'>['validation']) {
  const exclusiveValues = rules.choices
    .filter(({ isExclusive }) => isExclusive)
    .map(({ value }) => value)

  return z
    .array(choiceSchema(rules))
    .transform((values) => [...new Set(values)])
    .pipe(z.array(z.string()).min(rules.minItems).max(rules.maxItems))
    .refine(
      (values) =>
        values.length < 2 ||
        !values.some((value) => exclusiveValues.includes(value)),
      'Contains a choice that cannot be combined with others',
    )
}

// About 1 km: enough for matching, without storing where someone lives.
const roundCoordinate = (degrees: number) => Math.round(degrees * 100) / 100

const locationSchema = z.object({
  name: textSchema(200),
  region: z.string().trim().max(200),
  latitude: z.number().min(-90).max(90).transform(roundCoordinate),
  longitude: z.number().min(-180).max(180).transform(roundCoordinate),
})

const photosSchema = ({
  minItems,
  maxItems,
}: RequirementOf<'photos'>['validation']) =>
  z
    // IDs only. Links would let a profile show pictures from anywhere.
    .array(z.string().regex(/^[\w-]{1,128}$/, 'Must be a photo ID'))
    .min(minItems)
    .max(maxItems)
    .refine((ids) => new Set(ids).size === ids.length, 'Contains duplicates')

/** Builds the check for an answer from the requirement stored in MongoDB. */
export function createAnswerSchema(requirement: ProfileRequirement): z.ZodType {
  switch (requirement.dataType) {
    case 'text':
    case 'bio':
      return textSchema(requirement.validation.maxLength)
    case 'date_of_birth':
      return dateOfBirthSchema(requirement.validation)
    case 'choice':
      return choiceSchema(requirement.validation)
    case 'choices':
      return choicesSchema(requirement.validation)
    case 'location':
      return locationSchema
    case 'photos':
      return photosSchema(requirement.validation)
  }
}
