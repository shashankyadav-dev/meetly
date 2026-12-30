import type { z } from 'zod'

/** Lists every problem as "field: reason". Never includes the input. */
export const describeProblems = (error: z.ZodError, root: string): string =>
  error.issues
    .map(({ path, message }) => [path.join('.') || root, message].join(': '))
    .join('; ')
