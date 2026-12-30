import { LIKELIHOODS, type PhotoRatings } from '../lib/vision.ts'

export type RejectionReason = keyof PhotoRatings

export type ModerationResult =
  | { status: 'approved' }
  | { status: 'rejected'; reasons: RejectionReason[] }

/** The lowest likelihood that is refused. */
const REJECTED_FROM: PhotoRatings = {
  adult: 'LIKELY',
  violence: 'LIKELY',
  // Beach photos are fine, and often rated as likely.
  racy: 'VERY_LIKELY',
}
const REASONS = Object.keys(REJECTED_FROM) as RejectionReason[]

/** Decides whether a photo may be used in a profile. */
export function moderatePhoto(ratings: PhotoRatings): ModerationResult {
  const reasons = REASONS.filter(
    (reason) =>
      LIKELIHOODS.indexOf(ratings[reason]) >=
      LIKELIHOODS.indexOf(REJECTED_FROM[reason]),
  )
  return reasons.length > 0
    ? { status: 'rejected', reasons }
    : { status: 'approved' }
}
