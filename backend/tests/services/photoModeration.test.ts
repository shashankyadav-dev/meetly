import { expect, it } from 'vitest'
import type { PhotoRatings } from '../../src/lib/vision.ts'
import { moderatePhoto } from '../../src/services/photoModeration.ts'

const harmless: PhotoRatings = {
  adult: 'VERY_UNLIKELY',
  racy: 'VERY_UNLIKELY',
  violence: 'VERY_UNLIKELY',
}

it.each<Partial<PhotoRatings>>([
  {},
  { adult: 'POSSIBLE' },
  { violence: 'POSSIBLE' },
  { racy: 'LIKELY' },
])('approves %j', (ratings) => {
  expect(moderatePhoto({ ...harmless, ...ratings })).toEqual({
    status: 'approved',
  })
})

it.each<[Partial<PhotoRatings>, string[]]>([
  [{ adult: 'LIKELY' }, ['adult']],
  [{ adult: 'VERY_LIKELY' }, ['adult']],
  [{ violence: 'LIKELY' }, ['violence']],
  [{ violence: 'VERY_LIKELY' }, ['violence']],
  [{ racy: 'VERY_LIKELY' }, ['racy']],
  [
    { adult: 'LIKELY', racy: 'VERY_LIKELY', violence: 'LIKELY' },
    ['adult', 'violence', 'racy'],
  ],
])('rejects %j because of %j', (ratings, reasons) => {
  expect(moderatePhoto({ ...harmless, ...ratings })).toEqual({
    status: 'rejected',
    reasons,
  })
})
