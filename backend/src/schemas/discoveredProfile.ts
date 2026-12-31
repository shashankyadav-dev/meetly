import { z } from 'zod'

/** What Discover needs of a profile, whether of a user or a demo. */
export const publicAnswersSchema = z.object({
  firstName: z.string().min(1),
  dateOfBirth: z.iso.date(),
  // Drops the coordinates, which other users must not see.
  location: z.object({ name: z.string().min(1), region: z.string() }),
  interests: z.array(z.string()).default([]),
  bio: z.string().nullable().default(null),
})

export const userAnswersSchema = publicAnswersSchema.extend({
  photos: z.array(z.string()).min(1),
})

export const demoProfileSchema = publicAnswersSchema.extend({
  demoId: z.string().regex(/^demo-\d+$/),
})

export type PublicAnswers = z.infer<typeof publicAnswersSchema>
