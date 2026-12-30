import type { PhotoAnalysis } from '../../src/lib/vision.ts'

/** What Cloud Vision finds in an ordinary portrait. */
export const portrait: PhotoAnalysis = {
  ratings: {
    adult: 'VERY_UNLIKELY',
    racy: 'UNLIKELY',
    violence: 'VERY_UNLIKELY',
  },
  faces: [{ confidence: 0.98, area: 0.2 }],
  labels: [{ name: 'Smile', score: 0.95 }],
  text: { words: 0, area: 0 },
}
