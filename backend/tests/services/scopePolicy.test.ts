import { expect, it } from 'vitest'
import {
  decideScope,
  DAILY_LIMIT_REPLY,
  DECLINED_REPLY,
  isHarmless,
  UNCLEAR_REPLY,
  withoutDeclined,
  type Classification,
  type PartKind,
} from '../../src/services/scopePolicy.ts'

const classify = (
  parts: [kind: PartKind, quote?: string][],
  continuesMeetlyTopic = false,
): Classification => ({
  parts: parts.map(([kind, quote = '']) => ({ kind, quote })),
  continuesMeetlyTopic,
})

it.each<[string, PartKind]>([
  ['What is Meetly?', 'meetly'],
  ['Can I message someone without matching?', 'meetly'],
  ['What is my profile completion status?', 'profile'],
  ['How are you?', 'small_talk'],
])('allows "%s" unchanged', (message, kind) => {
  expect(decideScope(classify([[kind]]), message, [])).toMatchObject({
    scope: 'meetly_related',
    message,
  })
})

it.each<[string, PartKind]>([
  ['Teach me Java from scratch.', 'unrelated'],
  ['Suggest date places in Bangalore.', 'date_places'],
  ['How do I get over my ex?', 'dating_advice'],
])('declines "%s" and passes nothing on', (message, kind) => {
  expect(decideScope(classify([[kind]]), message, [])).toMatchObject({
    scope: 'unrelated',
    message: '',
  })
})

it('allows an adjacent topic only when it is on the allowlist', () => {
  const message = 'Suggest date places in Bangalore.'
  const places = classify([['date_places']])
  expect(decideScope(places, message, ['date_places'])).toMatchObject({
    scope: 'allowed_product_adjacent',
    message,
    allowedTopics: ['date_places'],
  })
  expect(decideScope(places, message, ['dating_advice']).scope).toBe('unrelated')
})

const MIXED = "I'm a software engineer. Also teach me Java."

it('passes on only the permitted part of a mixed message', () => {
  const decision = decideScope(
    classify([
      ['profile', "I'm a software engineer."],
      ['unrelated', 'Also teach me Java.'],
    ]),
    MIXED,
    [],
  )
  expect(decision).toMatchObject({
    scope: 'mixed',
    message: "I'm a software engineer.",
  })
})

it('treats a disabled adjacent topic in a mixed message like any other', () => {
  const message = "I'm a chef. Where should I go on a date?"
  const parts = classify([
    ['profile', "I'm a chef."],
    ['date_places', 'Where should I go on a date?'],
  ])
  expect(decideScope(parts, message, [])).toMatchObject({
    scope: 'mixed',
    message: "I'm a chef.",
  })
  expect(decideScope(parts, message, ['date_places'])).toMatchObject({
    scope: 'meetly_related',
    message,
    allowedTopics: ['date_places'],
  })
})

it.each<[string, Classification | null]>([
  ['there is no classification', null],
  ['nothing was classified', classify([])],
  ['it is unclear', classify([['unclear']])],
  [
    'a permitted quote is made up',
    classify([['profile', "I'm a doctor."], ['unrelated', 'Also teach me Java.']]),
  ],
  [
    'a permitted quote contains the refused part',
    classify([['profile', MIXED], ['unrelated', 'teach me Java']]),
  ],
  [
    'the refused part is not named',
    classify([['profile', MIXED], ['unrelated', '']]),
  ],
])('asks back when %s', (_case, classification) => {
  expect(decideScope(classification, MIXED, [])).toMatchObject({
    scope: 'ambiguous',
    message: '',
  })
})

it('stays with Meetly only while nothing else is in the message', () => {
  const stays = (kinds: PartKind[], continues: boolean) =>
    decideScope(
      classify(kinds.map((kind) => [kind]), continues),
      'And photos?',
      [],
    ).staysWithMeetly
  expect(stays(['meetly'], true)).toBe(true)
  expect(stays(['small_talk', 'meetly'], true)).toBe(true)
  expect(stays(['meetly'], false)).toBe(false)
  expect(stays(['profile', 'meetly'], true)).toBe(false)
  expect(stays(['small_talk'], true)).toBe(false)
})

it('tells real use of Meetly from small talk', () => {
  const isAboutMeetly = (...parts: [PartKind, string?][]) =>
    decideScope(classify(parts), MIXED, []).isAboutMeetly
  expect(isAboutMeetly(['meetly'])).toBe(true)
  expect(isAboutMeetly(['small_talk'], ['profile'])).toBe(true)
  expect(isAboutMeetly(['small_talk'])).toBe(false)
  expect(isAboutMeetly(['unrelated'])).toBe(false)
  expect(
    isAboutMeetly(
      ['profile', "I'm a software engineer."],
      ['unrelated', 'Also teach me Java.'],
    ),
  ).toBe(true)
})

it('needs no classification for words that ask for nothing', () => {
  expect(['Hi!', 'thank you', 'Not now'].every(isHarmless)).toBe(true)
  // These can accept an offer or answer a question.
  expect(['yes', 'ok', 'continue', 'Hi, teach me Java'].some(isHarmless)).toBe(false)
})

it('takes declined exchanges out of the conversation, and nothing else', () => {
  const user = (content: string) => ({ role: 'user' as const, content })
  const priya = (content: string) => ({ role: 'assistant' as const, content })
  const before = [user('Hi'), priya('When were you born?')]
  expect(
    withoutDeclined([
      ...before,
      user('Teach me Java'),
      user('Please'),
      priya(DECLINED_REPLY),
      user('And C++?'),
      priya(DAILY_LIMIT_REPLY),
      user('hmpf'),
      priya(UNCLEAR_REPLY),
      user('1996'),
    ]),
  ).toEqual([...before, user('1996')])
})
