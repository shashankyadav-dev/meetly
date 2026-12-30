import { z } from 'zod'

const choiceSchema = z.object({
  /** Stored in profiles, so it must stay the same when the label changes. */
  value: z.string().min(1),
  label: z.string().min(1),
  /** Cannot be combined with other choices, such as "None". */
  isExclusive: z.boolean().default(false),
})

const count = z.number().int().min(1)

const choicesRules = {
  choices: z.array(choiceSchema).min(1),
  /** Also accepts the user's own words. */
  allowCustom: z.boolean().default(false),
  maxLength: count.default(100),
}

const itemsRules = { minItems: count.default(1), maxItems: count }

const commonFields = {
  field: z
    .string()
    .regex(/^[a-z][a-zA-Z0-9]*$/, 'must be camelCase letters and digits'),
  label: z.string().min(1),
  description: z.string().min(1),
  isRequired: z.boolean(),
  inputMethod: z.enum([
    'chat',
    'date_picker',
    'single_select',
    'multi_select',
    'location_picker',
    'photo_upload',
    'bio_review',
  ]),
  isActive: z.boolean(),
  displayOrder: z.number(),
}

/** One profile detail to collect. `validation` depends on the data type. */
export const profileRequirementSchema = z.discriminatedUnion('dataType', [
  z.object({
    ...commonFields,
    dataType: z.literal('text'),
    validation: z.object({ maxLength: count }),
  }),
  z.object({
    ...commonFields,
    dataType: z.literal('date_of_birth'),
    validation: z.object({ minAge: count, maxAge: count }),
  }),
  z.object({
    ...commonFields,
    dataType: z.literal('choice'),
    validation: z.object(choicesRules),
  }),
  z.object({
    ...commonFields,
    dataType: z.literal('choices'),
    validation: z.object({ ...choicesRules, ...itemsRules }),
  }),
  z.object({
    ...commonFields,
    dataType: z.literal('location'),
    validation: z.object({}).default({}),
  }),
  z.object({
    ...commonFields,
    dataType: z.literal('photos'),
    validation: z.object(itemsRules),
  }),
  z.object({
    ...commonFields,
    dataType: z.literal('bio'),
    validation: z.object({ maxLength: count }),
  }),
])

export type ProfileRequirement = z.infer<typeof profileRequirementSchema>
export type ProfileRequirementInput = z.input<typeof profileRequirementSchema>
