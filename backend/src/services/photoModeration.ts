import {
  LIKELIHOODS,
  type PhotoAnalysis,
  type PhotoRatings,
} from '../lib/vision.ts'

export type RejectionReason =
  | keyof PhotoRatings
  | 'no_face'
  | 'screenshot'
  | 'document'
  | 'meme'

export type ReviewReason =
  | 'unclear_face'
  | 'possible_weapon'
  | 'possible_screenshot'
  | 'possible_document'
  | 'possible_meme'

export type ModerationResult =
  | { status: 'approved' }
  | { status: 'rejected'; reasons: RejectionReason[] }
  /** Uncertain. Nobody reviews photos yet, so it is not accepted either. */
  | { status: 'review_required'; reasons: ReviewReason[] }

/** The lowest likelihood that is refused. */
const REJECTED_FROM: PhotoRatings = {
  adult: 'LIKELY',
  violence: 'LIKELY',
  // Beach photos are fine, and often rated as likely.
  racy: 'VERY_LIKELY',
}
const RATED_REASONS = Object.keys(REJECTED_FROM) as (keyof PhotoRatings)[]

/** One face has to meet both. The area is a share of the photo. */
const CLEAR_FACE = { confidence: 0.7, area: 0.01 }

const WEAPONS = [
  'Weapon',
  'Gun',
  'Firearm',
  'Handgun',
  'Pistol',
  'Revolver',
  'Rifle',
  'Assault rifle',
  'Shotgun',
  'Machine gun',
]

function findForbiddenContent(ratings: PhotoRatings): RejectionReason[] {
  return RATED_REASONS.filter(
    (reason) =>
      LIKELIHOODS.indexOf(ratings[reason]) >=
      LIKELIHOODS.indexOf(REJECTED_FROM[reason]),
  )
}

/**
 * Decides whether a photo may be used in a profile. Every photo needs a clear
 * face. Text alone never counts against a photo that has one.
 */
export function moderatePhoto({
  ratings,
  faces,
  labels,
  text,
}: PhotoAnalysis): ModerationResult {
  const forbidden = findForbiddenContent(ratings)
  if (forbidden.length > 0) return { status: 'rejected', reasons: forbidden }

  const hasLabel = (names: string[], minScore: number) =>
    labels.some(({ name, score }) => names.includes(name) && score >= minScore)
  const isScreenshot = hasLabel(['Screenshot'], 0.8)
  // Animals pulling faces get this label too, but without a caption.
  const isMeme = hasLabel(['Internet meme'], 0.7) && text.words >= 3

  if (faces.length === 0) {
    // Refused in any case. The rest only makes the reason more helpful.
    const reason = isScreenshot
      ? 'screenshot'
      : text.words >= 100
        ? 'document'
        : isMeme
          ? 'meme'
          : 'no_face'
    return { status: 'rejected', reasons: [reason] }
  }

  const hasClearFace = faces.some(
    ({ confidence, area }) =>
      confidence >= CLEAR_FACE.confidence && area >= CLEAR_FACE.area,
  )
  const isDocument = hasLabel(['Document', 'Text'], 0.8) && text.area > 0.25
  const doubts: [boolean, ReviewReason][] = [
    [!hasClearFace, 'unclear_face'],
    [hasLabel(WEAPONS, 0.8), 'possible_weapon'],
    [isScreenshot, 'possible_screenshot'],
    [isDocument, 'possible_document'],
    [isMeme, 'possible_meme'],
  ]
  const reasons = doubts
    .filter(([applies]) => applies)
    .map(([, reason]) => reason)
  return reasons.length > 0
    ? { status: 'review_required', reasons }
    : { status: 'approved' }
}
