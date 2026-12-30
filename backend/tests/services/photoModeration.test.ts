import { describe, expect, it } from 'vitest'
import type { PhotoAnalysis, PhotoRatings } from '../../src/lib/vision.ts'
import { moderatePhoto } from '../../src/services/photoModeration.ts'
import { portrait } from '../helpers/photoAnalysis.ts'

const approved = { status: 'approved' }
const rejected = (...reasons: string[]) => ({ status: 'rejected', reasons })
const review = (...reasons: string[]) => ({ status: 'review_required', reasons })

const moderate = (changes: Partial<PhotoAnalysis>) =>
  moderatePhoto({ ...portrait, ...changes })
const rate = (ratings: Partial<PhotoRatings>) =>
  moderate({ ratings: { ...portrait.ratings, ...ratings } })
const label = (name: string, score: number) => [{ name, score }]

describe('SafeSearch', () => {
  it.each<Partial<PhotoRatings>>([
    {},
    { adult: 'POSSIBLE' },
    { violence: 'POSSIBLE' },
    { racy: 'LIKELY' },
  ])('approves %j', (ratings) => {
    expect(rate(ratings)).toEqual(approved)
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
    expect(rate(ratings)).toEqual(rejected(...reasons))
  })

  it('counts before everything else', () => {
    const ratings = { ...portrait.ratings, adult: 'LIKELY' } as const
    expect(moderate({ ratings, faces: [] })).toEqual(rejected('adult'))
  })
})

describe('faces', () => {
  it.each([
    ['a face at both limits', [{ confidence: 0.7, area: 0.01 }]],
    [
      'a group with one clear face',
      [
        { confidence: 0.5, area: 0.002 },
        { confidence: 0.9, area: 0.03 },
        { confidence: 0.6, area: 0.05 },
      ],
    ],
  ])('approves %s', (_case, faces) => {
    expect(moderate({ faces })).toEqual(approved)
  })

  it.each([
    ['an uncertain face', [{ confidence: 0.69, area: 0.2 }]],
    ['a tiny face', [{ confidence: 0.99, area: 0.009 }]],
    [
      'a large uncertain and a small certain face',
      [
        { confidence: 0.6, area: 0.2 },
        { confidence: 0.99, area: 0.005 },
      ],
    ],
  ])('does not decide on %s', (_case, faces) => {
    expect(moderate({ faces })).toEqual(review('unclear_face'))
  })

  it('rejects a photo without a face', () => {
    expect(moderate({ faces: [], labels: label('Mountain', 0.99) })).toEqual(
      rejected('no_face'),
    )
  })
})

describe('without a face', () => {
  it.each<[string, Partial<PhotoAnalysis>, string]>([
    ['a screenshot', { labels: label('Screenshot', 0.8) }, 'screenshot'],
    ['a doubtful screenshot', { labels: label('Screenshot', 0.79) }, 'no_face'],
    ['a document', { text: { words: 100, area: 0.1 } }, 'document'],
    ['a sign', { text: { words: 99, area: 0.3 } }, 'no_face'],
    [
      'a meme',
      { labels: label('Internet meme', 0.7), text: { words: 3, area: 0.1 } },
      'meme',
    ],
    [
      'a picture without words that looks like a meme',
      { labels: label('Internet meme', 0.9) },
      'no_face',
    ],
  ])('rejects %s', (_case, changes, reason) => {
    expect(moderate({ faces: [], ...changes })).toEqual(rejected(reason))
  })
})

describe('with a clear face', () => {
  it.each<[string, Partial<PhotoAnalysis>]>([
    ['a caption', { text: { words: 6, area: 0.02 } }],
    ['a lot of text and nothing else', { text: { words: 300, area: 0.9 } }],
    [
      'large text in front of a sign',
      { text: { words: 9, area: 0.5 }, labels: label('Font', 0.95) },
    ],
    [
      'a text label but little text',
      { text: { words: 9, area: 0.25 }, labels: label('Text', 0.95) },
    ],
    [
      'a costume',
      { labels: label('Fictional character', 0.95) },
    ],
    ['an ordinary object', { labels: label('Knife', 0.95) }],
    [
      'a doubtful meme',
      { text: { words: 9, area: 0.1 }, labels: label('Internet meme', 0.69) },
    ],
    [
      'a meme label without words',
      { text: { words: 2, area: 0.1 }, labels: label('Internet meme', 0.9) },
    ],
    ['a doubtful screenshot', { labels: label('Screenshot', 0.79) }],
    ['a doubtful weapon', { labels: label('Firearm', 0.79) }],
  ])('approves a portrait with %s', (_case, changes) => {
    expect(moderate(changes)).toEqual(approved)
  })

  it.each<[string, Partial<PhotoAnalysis>, string[]]>([
    ['a weapon', { labels: label('Firearm', 0.8) }, ['possible_weapon']],
    ['a screenshot', { labels: label('Screenshot', 0.8) }, ['possible_screenshot']],
    [
      'a meme',
      { labels: label('Internet meme', 0.7), text: { words: 3, area: 0.1 } },
      ['possible_meme'],
    ],
    [
      'a document, such as an identity card',
      { labels: label('Document', 0.8), text: { words: 40, area: 0.26 } },
      ['possible_document'],
    ],
    [
      'several of them',
      {
        labels: [...label('Rifle', 0.9), ...label('Screenshot', 0.9)],
        faces: [{ confidence: 0.5, area: 0.2 }],
      },
      ['unclear_face', 'possible_weapon', 'possible_screenshot'],
    ],
  ])('does not decide on what may be %s', (_case, changes, reasons) => {
    expect(moderate(changes)).toEqual(review(...reasons))
  })
})
