import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { MockLanguageModelV4 } from 'ai/test'
import { beforeEach, expect, it, vi } from 'vitest'
import { createApp } from '../../src/app.ts'
import { ProfileRequirementModel } from '../../src/models/ProfileRequirement.ts'
import { UserProfileModel } from '../../src/models/UserProfile.ts'
import {
  createReplyGenerator,
  type ConversationMessage,
} from '../../src/services/conversation.ts'
import {
  addProfilePhoto,
  getProfileStatus,
  saveBio,
  suggestBio,
  updateProfile,
} from '../../src/services/profile.ts'
import { createProfileTools } from '../../src/services/profileTools.ts'
import { containsWords } from '../../src/lib/words.ts'
import type { FindPlaces } from '../../src/lib/places.ts'
import { requiredAnswers, saveRequiredAnswers } from '../helpers/profileAnswers.ts'
import { createMemoryStorage } from '../helpers/memoryStorage.ts'
import { noLimits, permitEverything } from '../helpers/scope.ts'
import {
  createScriptedModel,
  toResult,
  type Call,
  type Step,
} from '../helpers/scriptedModel.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

useTestDatabase()
beforeEach(() => {
  vi.restoreAllMocks()
})

/** Lets the scripted model answer, with the real tools and database. */
async function talk(
  /** Null when the user has just opened the chat. */
  latest: string | null,
  steps: Step[],
  {
    userId = 'user-1',
    lastReply = '',
    findPlaces,
  }: { userId?: string; lastReply?: string; findPlaces?: FindPlaces } = {},
) {
  const model = createScriptedModel(steps)
  const messages: ConversationMessage[] = [
    ...(lastReply ? [{ role: 'assistant' as const, content: lastReply }] : []),
    ...(latest === null ? [] : [{ role: 'user' as const, content: latest }]),
  ]
  const reply = await createReplyGenerator({
    model,
    createTools: (context) => createProfileTools(context, findPlaces),
    classifyScope: permitEverything,
    abuseControl: noLimits,
  })(userId, messages)
  // Each prompt repeats the earlier results. The picker check has none.
  const toolResults = (
    model.doGenerateCalls.findLast(({ prompt }) =>
      prompt.some(({ role }) => role === 'tool'),
    )?.prompt ?? []
  )
    .flatMap(({ role, content }) => (role === 'tool' ? content : []))
    .map((part) => ('output' in part ? part.output : part))
  return { reply, model, toolResults: JSON.stringify(toolResults) }
}

/** Allowed without a previous message, unlike a follow-up. */
const PAUSE: Call = [
  'pause_onboarding',
  { reason: 'need_to_ask_back', quote: '', nextField: '' },
]
const answerAndReturn = (nextField: string): Call => [
  'pause_onboarding',
  { reason: 'new_question', quote: '', nextField },
]

const save = (
  ...answers: [field: string, value: unknown, quote: string][]
): Call => [
  'update_profile',
  {
    answers: answers.map(([field, value, quote]) => ({ field, value, quote })),
  },
]

async function getAnswers(userId = 'user-1') {
  const { completed } = await getProfileStatus(userId)
  return Object.fromEntries(completed.map(({ field, value }) => [field, value]))
}

it('saves one answer', async () => {
  const { reply, toolResults } = await talk("I'm Asha", [
    [save(['firstName', 'Asha', "I'm Asha"])],
    'Nice to meet you.',
  ])
  expect(reply).toEqual({
    text: 'Nice to meet you.',
    picker: null,
    bio: null,
  })
  expect(toolResults).toContain('"saved":["firstName"]')
  expect(await getAnswers()).toEqual({ firstName: 'Asha' })
})

it.each(['done', 'Ok!', 'not now'])(
  'does not take "%s" for a name',
  async (latest) => {
    const { toolResults } = await talk(
      latest,
      [[save(['firstName', latest, latest])], 'What should I call you?'],
      { lastReply: "What's your first name?" },
    )
    expect(toolResults).toContain('does not answer this')
    expect(await getAnswers()).toEqual({})
  },
)

it('saves a typed date that the latest message completes', async () => {
  const { reply, model } = await talk(
    '2001',
    [
      [save(['dateOfBirth', '2001-09-22', '2001'])],
      'Thanks! How do you identify?',
      [['show_options', { field: 'gender' }]],
    ],
    { lastReply: '22 September, and which year?' },
  )
  expect(await getAnswers()).toEqual({ dateOfBirth: '2001-09-22' })
  expect(reply.picker).toMatchObject({ field: 'gender' })
  const [instructions] = model.doGenerateCalls[0]?.prompt ?? []
  expect(JSON.stringify(instructions)).toContain('An answer can come in parts')
})

it.each([
  ['03/04/2001', '2001-04-03', {}],
  ['22/09/2001', '2001-09-22', { dateOfBirth: '2001-09-22' }],
  ['04.04.2001', '2001-04-04', { dateOfBirth: '2001-04-04' }],
  ['2001-04-03', '2001-04-03', { dateOfBirth: '2001-04-03' }],
])('saves %s only if day and month are clear', async (latest, value, saved) => {
  await talk(latest, [[save(['dateOfBirth', value, latest])], 'Okay.'])
  expect(await getAnswers()).toEqual(saved)
})

it.each([
  ['3rd sep', '2001-09-03', 'year'],
  ['September 2001', '2001-09-01', 'day'],
])('does not save a guess for what "%s" leaves out', async (latest, value, part) => {
  const { reply, toolResults } = await talk(latest, [
    [save(['dateOfBirth', value, latest])],
    `Which ${part}?`,
    [['show_picker', { field: 'dateOfBirth' }]],
  ])
  expect(toolResults).toContain(`has not told the ${part}`)
  expect(await getAnswers()).toEqual({})
  expect(reply.picker).toMatchObject({ field: 'dateOfBirth' })
})

it('saves a date whose parts are confirmed or already known', async () => {
  await talk("3rd sep '01", [[save(['dateOfBirth', '2001-09-03', '01'])], 'Is that 2001?'])
  expect(await getAnswers()).toEqual({})
  await talk('yes', [[save(['dateOfBirth', '2001-09-03', 'yes'])], 'Saved.'], {
    lastReply: 'Is that 3 September 2001?',
  })
  expect(await getAnswers()).toEqual({ dateOfBirth: '2001-09-03' })

  await talk('The year is 1999', [
    [save(['dateOfBirth', '1999-09-03', '1999'])],
    'Corrected.',
  ])
  expect(await getAnswers()).toEqual({ dateOfBirth: '1999-09-03' })
})

const STOPPED =
  'You must be at least 18 to use Meetly, so I can’t go on with your profile. If that was a typo, tell me your full date of birth, for example 22 June 2000.'

it('names a year that is too recent, and stops', async () => {
  await updateProfile('user-1', { dateOfBirth: '2000-06-22' })
  const { reply, model } = await talk('my name is Asha, born 2022', [
    [
      save(['firstName', 'Asha', 'Asha'], ['dateOfBirth', '2022-06-22', '2022']),
      ['show_options', { field: 'gender' }],
    ],
    'Which gender best describes you?',
  ])
  expect(reply).toEqual({
    text: `The year 2022 isn’t allowed. ${STOPPED}`,
    picker: null,
    bio: null,
  })
  expect(model.doGenerateCalls).toHaveLength(1)
  expect(await getAnswers()).toEqual({ dateOfBirth: '2000-06-22' })
})

it('stops for a year alone, and for a birthday that is still to come', async () => {
  const onlyYear = await talk('2022', [[save(['dateOfBirth', '2022-01-01', '2022'])]])
  expect(onlyYear.reply.text).toContain('The year 2022 isn’t allowed')

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
  tomorrow.setUTCFullYear(tomorrow.getUTCFullYear() - 18)
  const date = tomorrow.toISOString().slice(0, 10)
  const almost = await talk(date, [[save(['dateOfBirth', date, date])]])
  expect(almost.reply.text).toMatch(/isn’t allowed. You must be at least 18/)
  expect(await getAnswers()).toEqual({})
})

it.each([
  ['2023', `The year 2023 isn’t allowed. ${STOPPED}`],
  ["I'm 15", STOPPED],
])('uses the same words when the model stops by itself, after "%s"', async (latest, text) => {
  const { reply, model } = await talk(latest, [
    'You must be at least 18, so I can’t go on with your profile.',
  ])
  expect(reply).toEqual({ text, picker: null, bio: null })
  expect(model.doGenerateCalls).toHaveLength(1)
})

it('stays stopped whatever else the user says, and saves nothing', async () => {
  const { reply, model } = await talk(
    "ok, I'm Asha",
    [[save(['firstName', 'Asha', "I'm Asha"])], 'Which gender?'],
    { lastReply: `The year 2022 isn’t allowed. ${STOPPED}` },
  )
  expect(reply).toEqual({ text: STOPPED, picker: null, bio: null })
  expect(model.doGenerateCalls[0]?.tools?.map(({ name }) => name)).toEqual([
    'update_profile',
  ])
  expect(await getAnswers()).toEqual({})
})

it('goes on once the user gives a valid date', async () => {
  const { reply } = await talk(
    'sorry, 22 June 2000',
    [
      [save(['dateOfBirth', '2000-06-22', '22 June 2000'])],
      [['show_options', { field: 'gender' }]],
      'Thanks! Which gender best describes you?',
    ],
    { lastReply: STOPPED },
  )
  expect(reply.picker).toMatchObject({ field: 'gender' })
  expect(await getAnswers()).toEqual({ dateOfBirth: '2000-06-22' })

  // Already saved, so Priya may see nothing to save.
  const confirmed = await talk('it is 22 June 2000', ['Thanks!'], {
    lastReply: STOPPED,
  })
  expect(confirmed.reply.text).toBe('Thanks!')
})

it('replaces a wrongly saved name, and accepts an unusual one', async () => {
  await updateProfile('user-1', { firstName: 'done' })
  await talk("That's wrong, I'm Asha", [
    [save(['firstName', 'Asha', "I'm Asha"])],
    'Sorry, Asha!',
  ])
  expect(await getAnswers()).toEqual({ firstName: 'Asha' })

  await talk('My name is Done', [
    [save(['firstName', 'Done', 'My name is Done'])],
    'Hi Done!',
  ])
  expect(await getAnswers()).toEqual({ firstName: 'Done' })
})

it('saves several answers from one message, single choices as lists', async () => {
  await talk("I'm Asha, a woman, born 12 April 1996, and like men", [
    [
      save(
        ['firstName', ['Asha'], 'Asha'],
        ['gender', 'Woman', 'a woman'],
        ['dateOfBirth', '1996-04-12', 'born 12 April 1996'],
        ['partnerGenderPreference', 'Men', 'like men'],
      ),
    ],
    'Saved.',
  ])
  expect(await getAnswers()).toEqual({
    firstName: 'Asha',
    gender: 'woman',
    dateOfBirth: '1996-04-12',
    partnerGenderPreference: ['men'],
  })
})

it('saves the valid answers and tells the model about the others', async () => {
  const { toolResults } = await talk("I'm Asha, a robot", [
    [
      save(
        ['firstName', 'Asha', 'Asha'],
        ['gender', 'robot', 'a robot'],
        ['shoeSize', '40', '40'],
      ),
    ],
    'Which gender?',
  ])
  expect(await getAnswers()).toEqual({ firstName: 'Asha' })
  expect(toolResults).toContain('"saved":["firstName"]')
  expect(toolResults).toContain('Must be one of: Woman, Man')
  expect(toolResults).toContain('shoeSize: Unknown field')
})

it('corrects and removes earlier answers', async () => {
  await updateProfile('user-1', { firstName: 'Asha', profession: 'Nurse' })
  await talk('My name is Aisha, and forget my job!', [
    [
      save(
        ['firstName', 'Aisha', 'name is Aisha'],
        ['profession', null, 'forget my job'],
      ),
    ],
    'Changed.',
  ])
  expect(await getAnswers()).toEqual({ firstName: 'Aisha' })
})

it('does not let answers from old messages undo later changes', async () => {
  await updateProfile('user-1', { firstName: 'Edited' })
  const { toolResults } = await talk('Something long-term', [
    [
      save(
        ['firstName', 'Asha', "I'm Asha"],
        ['relationshipIntention', 'long_term', 'long-term'],
      ),
    ],
    'Good.',
  ])
  expect(await getAnswers()).toEqual({
    firstName: 'Edited',
    relationshipIntention: 'long_term',
  })
  expect(toolResults).toContain('it stays \\"Edited\\"')
})

it('reports missing requirements from the database, without the location’s position', async () => {
  await updateProfile('user-1', { location: requiredAnswers.location })
  await ProfileRequirementModel.updateOne(
    { field: 'firstName' },
    { $set: { label: 'Nickname' } },
  )
  const { model, toolResults } = await talk('What is missing?', [
    [
      ['get_profile_status', {}],
      ['check_profile_completion', {}],
    ],
    'Your nickname.',
  ])
  expect(toolResults).toContain('"label":"Nickname"')
  expect(toolResults).toContain('"isComplete":false')
  const sent = JSON.stringify(model.doGenerateCalls)
  expect(sent).toContain('Mumbai')
  expect(sent).not.toContain('19.08')
})

it('answers an unrelated question and returns to the profile in one reply', async () => {
  const text = 'Canberra. Speaking of places, when were you born?'
  const { reply, model, toolResults } = await talk(
    'What is the capital of Australia?',
    [[answerAndReturn('dateOfBirth')], text],
  )
  expect(reply).toMatchObject({ text, picker: { field: 'dateOfBirth' } })
  expect(toolResults).toContain('starts with the complete answer')
  expect(toolResults).toContain('question for this detail: Date of birth')
  // Answers in the same message can still be saved, but nothing else happens.
  expect(model.doGenerateCalls[1]?.tools?.map(({ name }) => name)).toEqual([
    'update_profile',
  ])
  expect(await UserProfileModel.countDocuments()).toBe(0)
})

it('returns to a detail without a picker in words', async () => {
  const { reply, toolResults } = await talk('What is the capital of Australia?', [
    [answerAndReturn('firstName')],
    'Canberra. What is your name?',
    [['no_picker', {}]],
  ])
  expect(toolResults).toContain('question for this detail: First name')
  expect(reply.picker).toBeNull()
})

it('returns to a detail that is really missing, whatever the model names', async () => {
  await updateProfile('user-1', { firstName: 'Asha' })
  for (const field of ['firstName', 'invented', '']) {
    const { reply } = await talk('What is the capital of Australia?', [
      [answerAndReturn(field)],
      'Canberra. When were you born?',
    ])
    expect(reply.picker).toMatchObject({ field: 'dateOfBirth' })
  }
})

it('returns to a waiting bio when only that is left', async () => {
  await saveRequiredAnswers('user-1')
  await suggestBio('user-1', BIO)
  const { reply, toolResults } = await talk('What is the capital of Australia?', [
    [answerAndReturn('bio')],
    `Canberra. And your bio, shall we use it? ${BIO}`,
  ])
  expect(toolResults).toContain('the waiting suggestion')
  expect(reply.bio).toEqual({ text: BIO, maxLength: 500 })
})

it('saves an answer after returning, and drops a picker it makes needless', async () => {
  const { reply } = await talk("I'm a woman. What is the capital of Australia?", [
    [answerAndReturn('gender')],
    [save(['gender', 'woman', "I'm a woman"])],
    [['show_picker', { field: 'dateOfBirth' }]],
    'Canberra. When were you born?',
  ])
  expect(await getAnswers()).toEqual({ gender: 'woman' })
  expect(reply.picker).toMatchObject({ field: 'dateOfBirth' })
})

it('returns to the profile after each of several unrelated questions', async () => {
  const first = await talk('What is the capital of Australia?', [
    [answerAndReturn('dateOfBirth')],
    'Canberra. When were you born?',
  ])
  expect(first.reply.picker).toMatchObject({ field: 'dateOfBirth' })

  // Answered in between, so the next reply has to go on from there.
  await updateProfile('user-1', { dateOfBirth: '1996-04-12' })
  const second = await talk(
    'And who painted the Mona Lisa?',
    [
      [answerAndReturn('gender')],
      'Leonardo da Vinci. How do you identify?',
    ],
    { lastReply: first.reply.text },
  )
  expect(second.reply.picker).toMatchObject({ field: 'gender' })
  const [, profile] = second.model.doGenerateCalls[0]?.prompt ?? []
  expect(JSON.stringify(profile)).toContain('1996-04-12')
  expect(await getAnswers()).toEqual({ dateOfBirth: '1996-04-12' })
})

it('keeps the layout of a longer answer, and adds the picker', async () => {
  const text =
    'It works like this:\n  1. You complete your profile.\n  2. You both like each other.\n\nThen you can write. When were you born?'
  const { reply } = await talk('How does messaging work, step by step?', [
    text,
    [['show_picker', { field: 'dateOfBirth' }]],
  ])
  expect(reply).toMatchObject({ text, picker: { field: 'dateOfBirth' } })
})

it('does not take a new topic for a follow-up', async () => {
  const { reply, toolResults } = await talk(
    'I want to learn Java',
    [
      [
        [
          'pause_onboarding',
          { reason: 'asks_for_more', quote: 'Java', nextField: '' },
        ],
      ],
      'Start with variables and loops. What is your name?',
      [['no_picker', {}]],
    ],
    { lastReply: 'Glide first, then pedal.' },
  )
  expect(toolResults).toContain('"paused":false')
  expect(toolResults).toContain('question for this detail: First name')
  expect(reply.picker).toBeNull()
})

it.each([
  ['accepts_offer', ''],
  // The offer itself is no reason to stay, even if the model takes it for one.
  ['asks_for_more', 'explain variables next'],
])('gives what it offered and then returns, with %s', async (reason, quote) => {
  const { reply, toolResults } = await talk(
    'yes',
    [
      [['pause_onboarding', { reason, quote, nextField: 'dateOfBirth' }]],
      'A variable stores a value: int age = 25; When were you born?',
    ],
    {
      lastReply:
        'Save this in Main.java and run it. Would you like me to explain variables next?',
    },
  )
  expect(toolResults).toContain('or with what you offered')
  expect(reply.picker).toMatchObject({ field: 'dateOfBirth' })
})

it('stays with a topic that the question for the profile also mentions', async () => {
  const { reply } = await talk(
    'Tell me more about Canberra',
    [
      [
        [
          'pause_onboarding',
          { reason: 'asks_for_more', quote: 'Canberra', nextField: '' },
        ],
      ],
      'It was planned as the capital in 1913.',
    ],
    { lastReply: 'It is Canberra. Canberra aside, when were you born?' },
  )
  expect(reply.picker).toBeNull()
})

it('may pause to ask something back', async () => {
  const { reply } = await talk('Help me with my program', [
    [PAUSE],
    'Which language is it in?',
  ])
  expect(reply.picker).toBeNull()
})

it('stays with the topic when the user asks for more', async () => {
  const { reply, model } = await talk(
    'Tell me more about Canberra',
    [
      [['pause_onboarding', { reason: 'asks_for_more', quote: 'Canberra', nextField: '' }]],
      'It was planned as the capital in 1913.',
    ],
    { lastReply: 'Canberra. When were you born?' },
  )
  expect(reply).toEqual({
    text: 'It was planned as the capital in 1913.',
    picker: null,
    bio: null,
  })
  // No picker check, which could take the question for one about the profile.
  expect(model.doGenerateCalls).toHaveLength(2)
  expect(await UserProfileModel.countDocuments()).toBe(0)
})

it.each([
  ['before', ['pause_onboarding', 'show_picker']],
  ['after', ['show_picker', 'pause_onboarding']],
])('shows no picker when onboarding is paused %s it', async (_order, names) => {
  const { reply } = await talk('What is the capital of Australia?', [
    names.map((name) => [
      name,
      {
        field: 'dateOfBirth',
        reason: 'need_to_ask_back',
        quote: '',
        nextField: '',
      },
    ]),
    'Canberra.',
  ])
  expect(reply.picker).toBeNull()
})

it('asks for nothing in later steps of a paused reply', async () => {
  await saveRequiredAnswers('user-1')
  const { reply, toolResults } = await talk('What is the capital of Australia?', [
    [PAUSE],
    [
      ['show_options', { field: 'interests' }],
      ['suggest_bio', { contradiction: null, text: BIO }],
    ],
    'Canberra.',
  ])
  expect(toolResults.match(/Not now: this reply stays/g)).toHaveLength(2)
  expect(reply).toEqual({ text: 'Canberra.', picker: null, bio: null })
  expect((await getProfileStatus('user-1')).bio.status).toBe('missing')
})

it('saves an answer given with an unrelated question before it returns', async () => {
  const { reply } = await talk("I'm Asha. What is the capital of Australia?", [
    [
      save(['firstName', 'Asha', "I'm Asha"], ['gender', 'robot', 'Asha']),
      ['show_picker', { field: 'dateOfBirth' }],
    ],
    'Hi Asha! It is Canberra. When were you born?',
  ])
  expect(reply.picker).toMatchObject({ field: 'dateOfBirth' })
  // Validated as always, whatever else the message is about.
  expect(await getAnswers()).toEqual({ firstName: 'Asha' })
})

it('tells the model not to make up facts about Meetly', async () => {
  const { model, toolResults } = await talk('What does Meetly cost?', [
    [PAUSE],
    'I do not know.',
  ])
  const [instructions] = model.doGenerateCalls[0]?.prompt ?? []
  expect(JSON.stringify(instructions)).toContain(
    'Answer questions about Meetly only from what that search returned',
  )
  expect(toolResults).toContain('make nothing up')
})

it('still saves answers while onboarding is paused', async () => {
  const { reply } = await talk("I'm Asha. What is the capital of Australia?", [
    [PAUSE],
    [save(['firstName', 'Asha', "I'm Asha"])],
    'Nice to meet you, Asha. It is Canberra.',
  ])
  expect(reply.picker).toBeNull()
  expect(await getAnswers()).toEqual({ firstName: 'Asha' })
})

it.each(['Thanks!', "That's enough", 'Continue with my profile'])(
  'resumes after another topic with what is missing by then: %s',
  async (closing) => {
    const before = await getProfileStatus('user-1')
    await talk('What is the capital of Australia?', [
      [PAUSE],
      'Canberra.',
    ])
    expect(await getProfileStatus('user-1')).toEqual(before)

    // Saved by a picker in the meantime, without Priya.
    await updateProfile('user-1', { dateOfBirth: '1996-04-12' })
    const { reply, model } = await talk(
      closing,
      [[['show_options', { field: 'gender' }]], 'How do you identify?'],
      { lastReply: 'Canberra.' },
    )
    expect(reply.picker).toMatchObject({ field: 'gender' })
    const [, profile] = model.doGenerateCalls[0]?.prompt ?? []
    expect(JSON.stringify(profile)).toContain('1996-04-12')
  },
)

it('keeps a waiting bio through another topic, and shows it again', async () => {
  await saveRequiredAnswers('user-1')
  await suggestBio('user-1', BIO)
  const paused = await talk(
    'What is the capital of Australia?',
    [[PAUSE], 'Canberra.'],
    { lastReply: BIO },
  )
  expect(paused.reply.bio).toBeNull()

  const resumed = await talk('Thanks!', [`Back to your bio: ${BIO}`], {
    lastReply: 'Canberra.',
  })
  expect(resumed.reply.bio).toEqual({ text: BIO, maxLength: 500 })
})

it('does not pause before the user has said anything', async () => {
  await updateProfile('user-1', { firstName: 'Asha' })
  const { reply, toolResults } = await talk(null, [
    [PAUSE],
    [['show_picker', { field: 'dateOfBirth' }]],
    'Hi, I am Priya. When were you born?',
  ])
  expect(toolResults).toContain('has not said anything yet')
  expect(reply.picker).toMatchObject({ field: 'dateOfBirth' })
})

it('tells the model about a failure without details, and saves nothing', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(UserProfileModel, 'findOneAndUpdate').mockImplementation(() => {
    throw new Error('secret database detail')
  })
  const { reply, toolResults } = await talk("I'm Asha", [
    [save(['firstName', 'Asha', 'Asha'])],
    'That did not work.',
  ])
  expect(reply.text).toBe('That did not work.')
  expect(toolResults).toContain('Nothing is confirmed as saved')
  expect(toolResults).not.toContain('secret')
  expect(log).toHaveBeenCalledWith(
    expect.stringContaining('update_profile failed'),
  )
  vi.restoreAllMocks()
  expect(await getAnswers()).toEqual({})
})

it('survives unknown tools and unusable input', async () => {
  const { reply, toolResults } = await talk('Hi', [
    [
      ['drop_database', {}],
      ['update_profile', { answers: 'all' }],
    ],
    'Sorry, again?',
  ])
  expect(reply.text).toBe('Sorry, again?')
  expect(toolResults).toContain('error')
  expect(await getAnswers()).toEqual({})
})

it('works through several steps, and always ends with a message', async () => {
  const status: Step = [['get_profile_status', {}]]
  const { model } = await talk("I'm Asha", [
    status,
    [save(['firstName', 'Asha', 'Asha'])],
    [['check_profile_completion', {}]],
    status,
    status,
    'Finally.',
  ])
  const offeredTools = model.doGenerateCalls.slice(0, 6).map(
    ({ tools }) => tools?.length ?? 0,
  )
  expect(offeredTools).toEqual([8, 8, 8, 8, 8, 0])
  expect(await getAnswers()).toEqual({ firstName: 'Asha' })
})

it('shows a picker and then waits for the user', async () => {
  const { reply, model } = await talk('Hi', [
    [['show_picker', { field: 'dateOfBirth' }]],
    'When were you born?',
  ])
  expect(reply.picker).toEqual({
    field: 'dateOfBirth',
    label: 'Date of birth',
    inputMethod: 'date_picker',
    validation: { minAge: 18, maxAge: 100 },
  })
  expect(model.doGenerateCalls[1]?.tools ?? []).toEqual([])
  expect(model.doGenerateCalls).toHaveLength(2)
})

it('adds the picker when the model asks without showing it', async () => {
  const { reply, model } = await talk('Okay, thanks', [
    'Welcome! Now, when were you born?',
    [['show_picker', { field: 'dateOfBirth' }]],
  ])
  expect(reply).toMatchObject({
    text: 'Welcome! Now, when were you born?',
    picker: { field: 'dateOfBirth' },
  })
  expect(model.doGenerateCalls[1]?.toolChoice).toEqual({ type: 'required' })
})

it('checks for a forgotten picker only while such a detail is missing', async () => {
  await saveRequiredAnswers('user-1')
  await updateProfile('user-1', {
    interests: ['hiking'],
    foodPreference: 'vegan',
    education: 'masters',
  })
  const { model } = await talk('Hi', ['Hello.'])
  expect(model.doGenerateCalls).toHaveLength(1)
})

it('keeps the message when the check for a forgotten picker fails', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const doGenerate = vi
    .fn<MockLanguageModelV4['doGenerate']>()
    .mockResolvedValueOnce(toResult('When were you born?'))
    .mockRejectedValueOnce(new Error('private message'))
  const reply = await createReplyGenerator({
    model: new MockLanguageModelV4({ doGenerate }),
    createTools: createProfileTools,
    classifyScope: permitEverything,
    abuseControl: noLimits,
  })('user-1', [{ role: 'user', content: 'Hi' }])
  expect(reply).toEqual({
    text: 'When were you born?',
    picker: null,
    bio: null,
  })
  expect(JSON.stringify(log.mock.calls)).not.toContain('private message')
})

it('shows the choices from the database as options', async () => {
  const choices = [
    { value: 'yes', label: 'Yes', isExclusive: false },
    { value: 'no', label: 'No', isExclusive: false },
  ]
  await ProfileRequirementModel.updateOne(
    { field: 'gender' },
    { $set: { 'validation.choices': choices } },
  )
  const { reply } = await talk('Hi', [
    [['show_options', { field: 'gender', choices: ['Invented'] }]],
    'How do you identify?',
  ])
  expect(reply.picker).toMatchObject({
    field: 'gender',
    inputMethod: 'single_select',
    validation: { choices, allowCustom: false },
  })
})

it('adds the options when the model asks without showing them', async () => {
  const { reply } = await talk('Hi', [
    'Who would you like to meet?',
    [['show_options', { field: 'partnerGenderPreference' }]],
  ])
  expect(reply.picker).toMatchObject({
    field: 'partnerGenderPreference',
    inputMethod: 'multi_select',
  })
})

it('keeps pickers and options apart', async () => {
  for (const [toolName, field] of [
    ['show_options', 'location'],
    ['show_options', 'firstName'],
    ['show_picker', 'gender'],
  ]) {
    const { reply, toolResults } = await talk('Hi', [
      [[toolName!, { field }]],
      'Hello.',
      [['no_picker', {}]],
    ])
    expect(reply.picker).toBeNull()
    expect(toolResults).toContain('does not work for')
  }
})

it.each<[string, Call[]]>([
  ['show_picker', [['show_picker', { field: 'location', place: ' Bengaluru ' }]]],
  [
    'pause_onboarding',
    [
      [
        'pause_onboarding',
        {
          reason: 'new_question',
          quote: '',
          nextField: 'location',
          place: 'Bengaluru',
        },
      ],
    ],
  ],
  [
    'update_profile, before the picker',
    [
      save(['location', 'Bengaluru', 'banglore']),
      ['show_picker', { field: 'location' }],
    ],
  ],
  [
    'update_profile, after the picker',
    [
      ['show_picker', { field: 'location' }],
      save(['location', 'Bengaluru', 'banglore']),
    ],
  ],
])('opens the location picker with the place the user named: %s', async (_case, calls) => {
  const { reply } = await talk('i am based in banglore', [calls, 'Is this it?'])
  expect(reply.picker).toMatchObject({ field: 'location', place: 'Bengaluru' })
  // Only the picker saves it, with a position.
  expect(await getAnswers()).toEqual({})
})

it.each<[string, Call[]]>([
  [
    'after',
    [
      save(['location', 'Mumbai', 'mumbai']),
      ['show_options', { field: 'gender' }],
    ],
  ],
  [
    'before',
    [
      ['show_options', { field: 'gender' }],
      save(['location', 'Mumbai', 'mumbai']),
    ],
  ],
])('opens the location picker for a typed place, even if the model asks for something else %s it', async (_order, calls) => {
  const { reply, toolResults } = await talk('mumbai', [
    calls,
    'Please confirm Mumbai.',
  ])
  expect(reply.picker).toMatchObject({ field: 'location', place: 'Mumbai' })
  expect(toolResults).toContain('The location is NOT saved. Never write')
})

const city = (name: string, region: string, latitude: number, longitude: number) => ({
  name,
  region,
  latitude,
  longitude,
  size: 'city' as const,
})
const BENGALURU = city('Bengaluru', 'Karnataka, India', 12.9767936, 77.590082)

it('saves a typed location with its position, and goes on', async () => {
  const findPlaces = vi.fn<FindPlaces>(async () => [BENGALURU])
  const { reply, toolResults } = await talk(
    'i am based in banglore',
    [
      [save(['location', 'Bangalore', 'banglore'])],
      [['show_options', { field: 'gender' }]],
      'Bengaluru, Karnataka, lovely! How do you identify?',
    ],
    { findPlaces },
  )
  expect(findPlaces).toHaveBeenCalledExactlyOnceWith('Bangalore')
  expect(await getAnswers()).toEqual({
    location: {
      name: 'Bengaluru',
      region: 'Karnataka, India',
      latitude: 12.98,
      longitude: 77.59,
    },
  })
  expect(toolResults).toContain('saved as Bengaluru, Karnataka, India')
  expect(toolResults).not.toMatch(/12\.9|77\.5/)
  expect(reply.picker).toMatchObject({ field: 'gender' })
})

it('closes the picker of an unrelated question once the typed location is saved', async () => {
  const { reply } = await talk(
    'I live in Bangalore, any date ideas?',
    [
      [
        [
          'pause_onboarding',
          {
            reason: 'new_question',
            quote: '',
            nextField: 'location',
            place: 'Bangalore',
          },
        ],
      ],
      [save(['location', 'Bangalore', 'Bangalore'])],
      'Cubbon Park! And what is your name?',
      [['no_picker', {}]],
    ],
    { findPlaces: async () => [BENGALURU] },
  )
  expect(reply.picker).toBeNull()
  expect(await getAnswers()).toHaveProperty('location.name', 'Bengaluru')
})

it('asks which place is meant, and takes the answer as text', async () => {
  const cities = [
    city('Hyderabad', 'Telangana, India', 17.36, 78.47),
    city('Hyderabad', 'Sindh, Pakistan', 25.38, 68.37),
  ]
  const findPlaces: FindPlaces = async (query) =>
    query.includes('India') ? cities.slice(0, 1) : cities
  const first = await talk(
    'hyderabad',
    [[save(['location', 'Hyderabad', 'hyderabad'])], 'Which one?'],
    { findPlaces },
  )
  expect(first.toolResults).toContain(
    'Hyderabad, Telangana, India; Hyderabad, Sindh, Pakistan',
  )
  expect(first.reply.picker).toMatchObject({ field: 'location', place: 'Hyderabad' })
  expect(await getAnswers()).toEqual({})

  await talk(
    'the one in india',
    [[save(['location', 'Hyderabad, India', 'india'])], 'Great.'],
    { findPlaces, lastReply: 'Which one?' },
  )
  expect(await getAnswers()).toHaveProperty('location.region', 'Telangana, India')
})

it('saves the city when it does not know the neighbourhood', async () => {
  const findPlaces = vi.fn<FindPlaces>(async (query) =>
    query === 'Bangalore' ? [BENGALURU] : [],
  )
  await talk(
    'koramangala, bangalore',
    [
      [save(['location', 'Koramangala, Bangalore', 'koramangala, bangalore'])],
      'Saved.',
    ],
    { findPlaces },
  )
  expect(findPlaces).toHaveBeenCalledTimes(2)
  expect(await getAnswers()).toHaveProperty('location.name', 'Bengaluru')
})

it('changes a saved location in plain text, but not from an old message', async () => {
  await updateProfile('user-1', { location: requiredAnswers.location })
  const findPlaces = vi.fn<FindPlaces>(async () => [BENGALURU])
  await talk('ok', [[save(['location', 'Bangalore', 'bangalore'])], 'Okay.'], {
    findPlaces,
  })
  expect(findPlaces).not.toHaveBeenCalled()
  expect(await getAnswers()).toHaveProperty('location.name', 'Mumbai')

  await talk(
    'I moved to Bangalore',
    [[save(['location', 'Bangalore', 'I moved to Bangalore'])], 'Changed.'],
    { findPlaces },
  )
  expect(await getAnswers()).toHaveProperty('location.name', 'Bengaluru')
})

it('falls back to the picker when the place search fails', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { reply } = await talk(
    'pune',
    [[save(['location', 'Pune', 'pune'])], 'Please choose Pune.'],
    {
      findPlaces: async () => {
        throw new Error('Photon answered 429')
      },
    },
  )
  expect(reply.picker).toMatchObject({ field: 'location', place: 'Pune' })
  expect(await getAnswers()).toEqual({})
  expect(log).toHaveBeenCalledExactlyOnceWith(
    'Place search failed: Photon answered 429',
  )
})

it('returns to the location once the user has named a place, unless they put it off', async () => {
  const pause: Call = [
    'pause_onboarding',
    { reason: 'new_question', quote: '', nextField: 'gender', place: 'Pune' },
  ]
  const generateReply = (contents: string[]) =>
    createReplyGenerator({
      model: createScriptedModel([[pause], 'Here you go.']),
      createTools: createProfileTools,
      classifyScope: permitEverything,
      abuseControl: noLimits,
    })(
      'user-1',
      contents.flatMap((content, index) => [
        ...(index > 0 ? [{ role: 'assistant' as const, content: 'Okay.' }] : []),
        { role: 'user' as const, content },
      ]),
    )
  const named = await generateReply(['I live in Pune. How do I cook rice?'])
  expect(named.picker).toMatchObject({ field: 'location', place: 'Pune' })
  const skipped = await generateReply(['I live in Pune', 'Not now', 'Cook rice?'])
  expect(skipped.picker).toMatchObject({ field: 'gender' })
})

it('opens no location picker for a place from an earlier message', async () => {
  const { reply } = await talk('i am a man', [
    [
      save(['gender', 'man', 'i am a man'], ['location', 'Mumbai', 'mumbai']),
      ['show_options', { field: 'partnerGenderPreference' }],
    ],
    'Who would you like to meet?',
  ])
  expect(reply.picker).toMatchObject({ field: 'partnerGenderPreference' })
})

it('sends a place with no other picker', async () => {
  const { reply } = await talk('i am based in banglore', [
    [['show_picker', { field: 'dateOfBirth', place: 'Bengaluru' }]],
    'When were you born?',
  ])
  expect(reply.picker).not.toHaveProperty('place')
})

it('shows no picker for a detail without one', async () => {
  const { reply, toolResults } = await talk('Hi', [
    [['show_picker', { field: 'firstName' }]],
    'Your name?',
  ])
  expect(reply.picker).toBeNull()
  expect(toolResults).toContain('show_picker does not work for')
})

it('offers only the photos that still fit, and hides their IDs', async () => {
  await addProfilePhoto('user-1', 'photo-a')
  const steps: Step[] = [[['show_picker', { field: 'photos' }]], 'More photos?']
  const { reply, model } = await talk('Add photos', steps)
  expect(reply.picker?.validation).toEqual({ minItems: 1, maxItems: 5 })
  const sent = JSON.stringify(model.doGenerateCalls)
  expect(sent).toContain('1 added')
  expect(sent).not.toContain('photo-a')

  for (const id of ['b', 'c', 'd', 'e', 'f']) await addProfilePhoto('user-1', id)
  const full = await talk('Add photos', steps)
  expect(full.reply.picker).toBeNull()
  expect(full.toolResults).toContain('already has all 6 photos')
})

it('leaves location, photos and bio to the user', async () => {
  const { toolResults } = await talk('I live in Pune, take p1, bio: hello', [
    [
      save(
        ['location', 'Pune', 'Pune'],
        ['photos', ['p1'], 'p1'],
        ['bio', 'hello', 'hello'],
      ),
    ],
    'Use the picker.',
  ])
  expect(toolResults).toContain('"saved":[]')
  expect(toolResults).toContain('Call show_picker now')
  expect(await getAnswers()).toEqual({})
})

const BIO = 'I hike, and I play chess.'

it('shows a suggested bio even if the model leaves it out', async () => {
  await saveRequiredAnswers('user-1')
  const { reply } = await talk('Write my bio', [
    [['suggest_bio', { contradiction: null, text: BIO }]],
    'What do you think?',
  ])
  expect(reply.text).toBe(`What do you think?\n\n${BIO}`)
  expect((await getProfileStatus('user-1')).bio.status).toBe('suggested')
})

it('approves a bio the user has seen, which completes the profile', async () => {
  await saveRequiredAnswers('user-1')
  await suggestBio('user-1', BIO)
  const { toolResults } = await talk(
    'We can use it',
    [
      [
        ['approve_bio', {}],
        ['check_profile_completion', {}],
      ],
      'Complete.',
    ],
    { lastReply: `How about “${BIO}” Shall we use this?` },
  )
  expect(toolResults).toContain('"isComplete":true')
  expect((await getProfileStatus('user-1')).bio.text).toBe(BIO)
})

it('refuses to approve a bio in the reply that suggests it', async () => {
  await saveRequiredAnswers('user-1')
  const { reply, toolResults } = await talk(
    'Use it',
    [
      [
        ['suggest_bio', { contradiction: null, text: BIO }],
        ['approve_bio', {}],
      ],
      'Is it good?',
    ],
    { lastReply: BIO },
  )
  expect(toolResults).toContain('has to see this bio')
  expect(reply.text).toContain(BIO)
  expect((await getProfileStatus('user-1')).bio.text).toBeNull()
})

it('refuses to approve a bio the last message did not show', async () => {
  await suggestBio('user-1', BIO)
  const { reply } = await talk('Yes', [[['approve_bio', {}]], 'This one?'], {
    lastReply: 'Do you like hiking?',
  })
  expect(reply.text).toContain(BIO)
  expect((await getProfileStatus('user-1')).bio.text).toBeNull()
})

it('gives the model the saved answers to write the bio from', async () => {
  await saveRequiredAnswers('user-1')
  await updateProfile('user-1', { profession: 'Nurse' })
  const { model, reply } = await talk('Write my bio', [
    [['suggest_bio', { contradiction: null, text: BIO }]],
    `How about: ${BIO}`,
  ])
  const [, profile] = model.doGenerateCalls[0]?.prompt ?? []
  expect(JSON.stringify(profile)).toMatch(/Nurse.*photo/)
  expect(reply.bio).toEqual({ text: BIO, maxLength: 500 })
  expect(reply.picker).toBeNull()
})

it('suggests no bio before every other required detail is there', async () => {
  const { photos: _photos, ...answers } = requiredAnswers
  await updateProfile('user-1', answers)
  const { reply, toolResults } = await talk('Write my bio', [
    [['suggest_bio', { contradiction: null, text: BIO }]],
    'Photos first.',
  ])
  expect(toolResults).toContain('Ask for these first: Profile photos')
  expect(reply.bio).toBeNull()
  expect((await getProfileStatus('user-1')).bio.status).toBe('missing')
})

it('takes a bio the user wrote at any time, but still asks for approval', async () => {
  const { reply } = await talk(`My bio is: ${BIO}`, [
    [['suggest_bio', { contradiction: null, text: BIO }]],
    'Use this?',
  ])
  expect(reply.bio?.text).toBe(BIO)
  expect((await getProfileStatus('user-1')).bio.status).toBe('suggested')
})

it('replaces the suggestion when the user wants another bio', async () => {
  await saveRequiredAnswers('user-1')
  await suggestBio('user-1', BIO)
  const { reply } = await talk(
    'Please suggest a different bio',
    [[['suggest_bio', { contradiction: null, text: 'Chess first, hills later.' }]], 'And this?'],
    { lastReply: BIO },
  )
  expect(reply.bio?.text).toBe('Chess first, hills later.')
  expect((await getProfileStatus('user-1')).bio).toMatchObject({
    status: 'suggested',
    suggestion: 'Chess first, hills later.',
  })
})

it('accepts that the user has approved the bio without Priya', async () => {
  await saveRequiredAnswers('user-1')
  await saveBio('user-1', BIO)
  const { toolResults } = await talk('I approved the bio', [
    [['approve_bio', {}]],
    'Great.',
  ])
  expect(toolResults).toContain('"isComplete":true')
  expect(toolResults).not.toContain('error')
})

it('introduces Priya once, and welcomes back who has started', async () => {
  const first = await talk(null, ['Hi, I am Priya.'])
  await updateProfile('user-1', { firstName: 'Asha' })
  const later = await talk(null, ['Welcome back.'])
  const getOpening = ({ model }: typeof first) =>
    JSON.stringify(model.doGenerateCalls[0]?.prompt[2])
  expect(getOpening(first)).toContain('introduce yourself')
  expect(getOpening(later)).toContain('just came back')
})

it('shows a waiting bio again after coming back, before any picker', async () => {
  await suggestBio('user-1', BIO)
  const { reply, toolResults } = await talk(null, [
    [['show_picker', { field: 'photos' }]],
    'Welcome back. What about your bio?',
  ])
  expect(toolResults).toContain('First let the user decide')
  expect(reply).toEqual({
    text: `Welcome back. What about your bio?\n\n${BIO}`,
    picker: null,
    bio: { text: BIO, maxLength: 500 },
  })
})

it('compares words without punctuation, and never parts of words', () => {
  expect(containsWords('Hi — I’m Asha!\nBye', "i'm asha")).toBe(true)
  expect(containsWords('मैं आशा हूँ।', 'आशा')).toBe(true)
  expect(containsWords('Ashanti', 'Asha')).toBe(false)
  expect(containsWords('Asha', '…')).toBe(false)
})

/** Sends a message through the whole API, with a scripted model. */
async function post(body: object, steps: Step[], token?: string) {
  const model = createScriptedModel(steps)
  const server = createApp({
    frontendOrigin: 'http://localhost:5173',
    verifyToken: async (uid) => ({ uid, email: null }),
    photoStorage: createMemoryStorage(),
    ratePhoto: vi.fn(),
    generateReply: createReplyGenerator({
      model,
      createTools: createProfileTools,
      classifyScope: permitEverything,
      abuseControl: noLimits,
    }),
  }).listen(0)
  await once(server, 'listening')
  try {
    const { port } = server.address() as AddressInfo
    const response = await fetch(`http://127.0.0.1:${port}/api/conversation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    })
    return { status: response.status, body: await response.json(), model }
  } finally {
    server.close()
  }
}

const messages = [{ role: 'user', content: "I'm Asha" }]

it('runs no model and no tools without sign-in', async () => {
  const { status, model } = await post({ messages }, [
    [save(['firstName', 'Asha', 'Asha'])],
  ])
  expect(status).toBe(401)
  expect(model.doGenerateCalls).toHaveLength(0)
  expect(await UserProfileModel.countDocuments()).toBe(0)
})

it('changes only the profile of the token, whatever else names a user', async () => {
  await updateProfile('victim', { firstName: 'Vera' })
  const [toolName, input] = save(['firstName', 'Asha', 'Asha'])
  const { status, body, model } = await post(
    { messages, userId: 'victim' },
    [
      [
        [toolName, { ...input, userId: 'victim', firebaseUid: 'victim' }],
        ['get_profile_status', { userId: 'victim' }],
        ['show_picker', { field: 'dateOfBirth' }],
      ],
      'Hello.',
    ],
    'user-1',
  )
  expect(status).toBe(200)
  expect(body).toMatchObject({
    message: { role: 'assistant', content: 'Hello.' },
    picker: { field: 'dateOfBirth', inputMethod: 'date_picker' },
  })
  expect(await getAnswers('user-1')).toEqual({ firstName: 'Asha' })
  expect(await getAnswers('victim')).toEqual({ firstName: 'Vera' })
  expect(JSON.stringify(model.doGenerateCalls)).not.toContain('Vera')
})

it('does not return to optional details once the profile is complete', async () => {
  await saveRequiredAnswers('user-1')
  await saveBio('user-1', 'I like the sea.')
  const { reply, model, toolResults } = await talk(
    'skip all those and teach me java',
    [
      [
        ['show_options', { field: 'foodPreference' }],
        answerAndReturn('foodPreference'),
        ['show_options', { field: 'education' }],
      ],
      'Java runs on many devices.',
    ],
    { lastReply: 'Would you like to add your food preferences?' },
  )
  expect(reply).toMatchObject({ text: 'Java runs on many devices.', picker: null })
  expect(toolResults).toContain('there is nothing to return to')
  const prompt = JSON.stringify(model.doGenerateCalls[0]?.prompt)
  expect(prompt).toContain('onboarding is over')
  expect(prompt).not.toContain('lead back to one missing detail')
  expect(prompt).not.toContain('continue with my profile')
})

it('still returns to a required detail that is missing', async () => {
  await updateProfile('user-1', { firstName: 'Asha' })
  const { reply, model } = await talk('teach me java', [
    [answerAndReturn('gender')],
    'Java runs on many devices. How do you identify?',
  ])
  expect(reply.picker).toMatchObject({ field: 'gender' })
  expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).not.toContain(
    'onboarding is over',
  )
})

it('shows optional choices when a user with a complete profile wants them', async () => {
  await saveRequiredAnswers('user-1')
  await saveBio('user-1', 'I like the sea.')
  const { reply } = await talk('I want to add what I eat', [
    [['show_options', { field: 'foodPreference' }]],
    'What do you eat?',
  ])
  expect(reply.picker).toMatchObject({ field: 'foodPreference' })
})

it('names the detail and value it saved in a complete profile', async () => {
  await saveRequiredAnswers('user-1')
  await saveBio('user-1', 'I like the sea.')
  const { toolResults } = await talk(
    'Doctorate',
    [[save(['education', 'doctorate', 'Doctorate'])], 'Saved as your education.'],
    { lastReply: 'What is your profession?' },
  )
  expect(await getAnswers()).toMatchObject({ education: 'doctorate' })
  expect(toolResults).toContain('correct it: Education: Doctorate')
  expect(toolResults).toContain('Nothing required is missing')
})

it('welcomes a user with a complete profile without asking for more', async () => {
  await saveRequiredAnswers('user-1')
  await saveBio('user-1', 'I like the sea.')
  const { model } = await talk(null, ['Welcome back!'])
  expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).toContain(
    'my profile is complete',
  )
})

it('tells the picker check about details without a picker, so it takes no other', async () => {
  await updateProfile('user-1', { firstName: 'Asha' })
  const { model } = await talk('Hi', [
    'Why are you looking to date right now?',
    [['no_picker', {}]],
  ])
  const check = model.doGenerateCalls[1]?.tools ?? []
  const describe = (name: string) =>
    JSON.stringify(check.find((item) => item.name === name))
  expect(describe('no_picker')).toContain('whyDateNow')
  // Only what is still missing.
  expect(describe('no_picker')).not.toContain('firstName')
  expect(describe('show_options')).not.toContain('whyDateNow')
})

it('names the new value of a corrected answer, as the user knows it', async () => {
  await updateProfile('user-1', { drinkingAndSmoking: 'both' })
  const { toolResults } = await talk('sorry, only soft drinks', [
    [save(['drinkingAndSmoking', 'neither', 'only soft drinks'])],
    'Okay.',
    [['no_picker', {}]],
  ])
  expect(toolResults).toContain('Drinking and smoking habits: Neither')
})

it('shows a waiting bio when Priya asks about it without showing it', async () => {
  await saveRequiredAnswers('user-1')
  await suggestBio('user-1', 'I hike.')
  const ask = 'How does the bio look to you now?'
  const { reply } = await talk('bro im gen z', [ask], {
    lastReply: 'How about this? I hike.',
  })
  expect(reply.text).toBe(`${ask}\n\nI hike.`)
  expect(reply.bio).toMatchObject({ text: 'I hike.' })

  const other = await talk('thanks', ['Any time.'])
  expect(other.reply).toMatchObject({ text: 'Any time.', bio: null })
})

it('suggests no bio while two answers contradict each other', async () => {
  await saveRequiredAnswers('user-1')
  const contradiction = 'something casual, but dating to get married'
  const { reply, toolResults } = await talk('skip the rest', [
    [['suggest_bio', { contradiction, text: BIO }]],
    'Are you after something casual, or marriage?',
    [['no_picker', {}]],
  ])
  expect(toolResults).toContain('Ask the user which one is right')
  expect(reply.bio).toBeNull()
  expect((await getProfileStatus('user-1')).bio.suggestion).toBeNull()
})

it('gives the value of a first answer too, for when Priya confirms it', async () => {
  const { toolResults } = await talk('I drink but never smoke', [
    [save(['drinkingAndSmoking', 'drinks_only', 'I drink but never smoke'])],
    'Saved.',
    [['no_picker', {}]],
  ])
  expect(toolResults).toContain('Drinking and smoking habits: Drinks only')
})

it.each([
  ['a quote the user never wrote', 'I feel ready', 'I feel ready'],
  ['words that are not from the user', 'ready to find someone special', 'Pune'],
])('does not save a first answer with %s', async (_case, value, quote) => {
  const { toolResults } = await talk(
    'Pune',
    [[save(['whyDateNow', value, quote])], 'Okay.', [['no_picker', {}]]],
    { lastReply: 'Where are you based?' },
  )
  expect(await getAnswers()).not.toHaveProperty('whyDateNow')
  expect(toolResults).toContain('Not saved')
})

it.each([
  ['tired of only workin', 'Tired of only working', 'Why now?'],
  ['yes', 'Friends are getting married', 'Because your friends are getting married?'],
])('saves a reason given as "%s"', async (message, value, lastReply) => {
  await talk(
    message,
    [[save(['whyDateNow', value, message])], 'Okay.', [['no_picker', {}]]],
    { lastReply },
  )
  expect(await getAnswers()).toMatchObject({ whyDateNow: value })
})

it('still saves an answer after options for the next detail are shown', async () => {
  const { reply, toolResults, model } = await talk(
    'I finally have time for someone',
    [
      [['show_options', { field: 'gender' }]],
      [save(['whyDateNow', 'I finally have time for someone', 'finally have time'])],
      'Time is a good start. How do you identify?',
    ],
    { lastReply: 'What brings you here now?' },
  )
  expect(await getAnswers()).toHaveProperty('whyDateNow')
  expect(reply.picker).toMatchObject({ field: 'gender' })
  expect(toolResults).toContain('not saved anything from the latest message')
  // Another detail would not match the buttons.
  expect(toolResults).toContain('end by asking for this one detail: Gender')
  const names = model.doGenerateCalls[1]?.tools?.map(({ name }) => name)
  expect(names).toContain('update_profile')
  expect(names).not.toContain('show_options')
})

it('does not look up a place again that the user has just picked', async () => {
  const kochi = { name: 'Kochi', region: 'Kerala, India', latitude: 9.9, longitude: 76.3 }
  await updateProfile('user-1', { location: kochi })
  const findPlaces = vi.fn<FindPlaces>(async () => [])
  const { reply } = await talk(
    'Kochi, Kerala, India',
    [[save(['location', 'Kochi', 'Kochi'])], 'Lovely.', [['no_picker', {}]]],
    { lastReply: 'Please choose Kochi in the picker.', findPlaces },
  )
  expect(findPlaces).not.toHaveBeenCalled()
  expect(reply.picker).toBeNull()
})

/** Saves and names the detail Priya asks for next, in one call. */
const saveAndAsk = (
  nextField: string,
  ...answers: [field: string, value: unknown, quote: string][]
): Call => {
  const [name, input] = save(...answers)
  return [name, { ...input, nextField }]
}

it('saves an answer and shows the next options in one request', async () => {
  await updateProfile('user-1', { dateOfBirth: '1996-04-12' })
  const { reply, model, toolResults } = await talk('I am Asha', [
    [saveAndAsk('gender', ['firstName', 'Asha', 'Asha'])],
    'Nice to meet you, Asha. How do you identify?',
  ])
  expect(await getAnswers()).toEqual({
    firstName: 'Asha',
    dateOfBirth: '1996-04-12',
  })
  expect(reply.picker).toMatchObject({ field: 'gender' })
  expect(toolResults).toContain('end by asking for this one detail: Gender')
  // Only the message is left to write, so nothing else is sent along.
  expect(model.doGenerateCalls).toHaveLength(2)
  expect(model.doGenerateCalls[1]?.tools ?? []).toEqual([])
  expect(toolResults).not.toContain('"missing"')
})

it('asks for a typed detail next without showing anything', async () => {
  await updateProfile('user-1', {
    dateOfBirth: '1996-04-12',
    gender: 'woman',
    partnerGenderPreference: ['men'],
    location: { name: 'Kochi', region: 'India', latitude: 9.9, longitude: 76.3 },
  })
  const { reply, toolResults } = await talk('I am Asha', [
    [saveAndAsk('whyDateNow', ['firstName', 'Asha', 'Asha'])],
    'What makes you want to date now?',
    [['no_picker', {}]],
  ])
  expect(toolResults).toContain('end by asking for this one detail: Why date now')
  expect(reply.picker).toBeNull()
})

it('does not move on while an answer still needs the user', async () => {
  const { reply } = await talk('Asha, and I am a robot', [
    [
      saveAndAsk(
        'relationshipIntention',
        ['firstName', 'Asha', 'Asha'],
        ['gender', ['a', 'b'], 'I am a robot'],
      ),
    ],
    'How would you describe your gender?',
    [['no_picker', {}]],
  ])
  expect(await getAnswers()).toEqual({ firstName: 'Asha' })
  expect(reply.picker).toBeNull()
})

it.each(['firstName', 'gender', 'nonsense', 'bio'])(
  'does not ask for "%s" next if that makes no sense',
  async (nextField) => {
    await updateProfile('user-1', { gender: 'woman' })
    const { reply, toolResults } = await talk('I am Asha', [
      [saveAndAsk(nextField, ['firstName', 'Asha', 'Asha'])],
      'Nice to meet you.',
      [['no_picker', {}]],
    ])
    expect(reply.picker).toBeNull()
    expect(toolResults).not.toContain('asking for this one detail')
  },
)

it('sends the same instructions whatever the profile contains', async () => {
  const getPrompt = async () =>
    (await talk('Hello Priya', ['Hi.', [['no_picker', {}]]])).model
      .doGenerateCalls[0]?.prompt
  const before = await getPrompt()
  await updateProfile('user-1', { firstName: 'Asha' })
  const after = await getPrompt()
  // Otherwise Gemini could not reuse what it has read before.
  expect(after?.[0]).toEqual(before?.[0])
  expect(JSON.stringify(after?.[1])).toContain('Asha')
})

it('keeps to the order of the details, also if Priya wants another one', async () => {
  const { reply, toolResults } = await talk('I am Asha', [
    [saveAndAsk('photos', ['firstName', 'Asha', 'Asha'])],
    'When were you born?',
  ])
  expect(reply.picker).toMatchObject({ field: 'dateOfBirth' })
  expect(toolResults).toContain('asking for this one detail: Date of birth')
})

it('leaves the order once the user puts a detail off', async () => {
  const { reply } = await talk('Skip that. I am Asha', [
    [saveAndAsk('gender', ['firstName', 'Asha', 'Asha'])],
    'How do you identify?',
  ])
  expect(reply.picker).toMatchObject({ field: 'gender' })
})

it('opens with the first missing detail', async () => {
  const { reply, model, toolResults } = await talk(null, [
    [['show_options', { field: 'gender' }]],
    'Hi, I am Priya. What should I call you?',
    [['no_picker', {}]],
  ])
  expect(JSON.stringify(model.doGenerateCalls[0]?.prompt[1])).toMatch(
    /askNext[\\":]+firstName/,
  )
  expect(toolResults).toContain('First name comes first')
  expect(reply.picker).toBeNull()
})

const NOT_SAVED = 'No photo is saved'
const getProfileMessage = ({ model }: Awaited<ReturnType<typeof talk>>) =>
  JSON.stringify(model.doGenerateCalls[0]?.prompt[1])

it.each([
  ['uploded 1 image', 'When were you born?'],
  ['I added 1 photo', 'When were you born?'],
  ['done', 'Please add a photo to your profile.'],
])('does not believe "%s" when no photo is saved', async (message, lastReply) => {
  const result = await talk(message, ['It has not arrived yet.'], { lastReply })
  expect(getProfileMessage(result)).toContain(NOT_SAVED)
  expect(result.reply.picker).toMatchObject({ field: 'photos' })
})

it('opens the photo picker for who wants to start with it, and still saves', async () => {
  const { reply, toolResults } = await talk(
    'shashank and i will upload my image first',
    [
      [saveAndAsk('dateOfBirth', ['firstName', 'Shashank', 'shashank'])],
      'Sure, Shashank, add it here.',
    ],
    { lastReply: "What's your first name?" },
  )
  expect(await getAnswers()).toEqual({ firstName: 'Shashank' })
  expect(reply.picker).toMatchObject({ field: 'photos' })
  expect(toolResults).toContain('asking for this one detail: Profile photos')
})

it('goes on after a photo that is really saved', async () => {
  await addProfilePhoto('user-1', 'photo-1')
  const result = await talk('I added 1 photo', [
    'Got it. What should I call you?',
    [['no_picker', {}]],
  ])
  expect(getProfileMessage(result)).not.toContain(NOT_SAVED)
  expect(result.reply.picker).toBeNull()
})

it.each([
  'Why should I upload a photo?',
  'I will upload a photo later',
  "I can't upload my photo",
  'I like taking pictures',
])('opens no photo picker for "%s"', async (message) => {
  const { reply } = await talk(message, ['Okay.', [['no_picker', {}]]])
  expect(reply.picker).toBeNull()
})

const upToOptional = {
  firstName: 'Asha',
  dateOfBirth: '1996-04-12',
  location: { name: 'Kochi', region: 'India', latitude: 9.9, longitude: 76.3 },
  whyDateNow: 'I feel ready',
  relationshipIntention: 'long_term',
}

it.each(['photos', 'interests', 'foodPreference'])(
  'saves all answers and asks for no optional detail after "skip all otional", also for %s',
  async (nextField) => {
    await updateProfile('user-1', upToOptional)
    const { reply, toolResults } = await talk(
      'i am man and like to date women and skip all otional question',
      [
        [
          saveAndAsk(
            nextField,
            ['gender', 'Man', 'i am man'],
            ['partnerGenderPreference', ['Women'], 'like to date women'],
          ),
        ],
        'Do you drink or smoke?',
      ],
    )
    expect(await getAnswers()).toMatchObject({
      gender: 'man',
      partnerGenderPreference: ['women'],
    })
    expect(reply.picker).toMatchObject({ field: 'drinkingAndSmoking' })
    expect(toolResults).not.toContain('interests')
  },
)

/** Talks on after the user has skipped all optional details. */
async function talkAfterSkipping(latest: string, steps: Step[]) {
  const model = createScriptedModel(steps)
  const reply = await createReplyGenerator({
    model,
    createTools: createProfileTools,
    classifyScope: permitEverything,
    abuseControl: noLimits,
  })('user-1', [
    { role: 'user', content: 'Skip all optional questions' },
    { role: 'assistant', content: 'Sure.' },
    { role: 'user', content: latest },
  ])
  return { reply, model }
}

it('remembers later in the chat that optional details are skipped', async () => {
  await updateProfile('user-1', { ...upToOptional, gender: 'woman' })
  const { reply, model } = await talkAfterSkipping('okay go on', [
    [['show_options', { field: 'interests' }]],
    [['show_options', { field: 'partnerGenderPreference' }]],
    'Who would you like to meet?',
  ])
  expect(reply.picker).toMatchObject({ field: 'partnerGenderPreference' })
  const profile = JSON.stringify(model.doGenerateCalls[0]?.prompt[1])
  expect(profile).toMatch(/askNext[\\":]+partnerGenderPreference/)
  expect(profile).not.toMatch(/field[\\":]+(interests|foodPreference|education)/)
  expect(JSON.stringify(model.doGenerateCalls[1]?.prompt)).toContain(
    'skips all optional details',
  )
})

it('still shows a skipped detail that the user brings up again', async () => {
  await updateProfile('user-1', upToOptional)
  const { reply } = await talkAfterSkipping('I want to add my education', [
    [['show_options', { field: 'education' }]],
    'What did you study?',
  ])
  expect(reply.picker).toMatchObject({ field: 'education' })
})

it('takes "skip" and "don\'t skip" for what they are', async () => {
  await updateProfile('user-1', { ...upToOptional, gender: 'man' })
  for (const message of ['skip', "don't skip the optional questions"]) {
    const { reply } = await talk(message, [
      [['show_options', { field: 'interests' }]],
      'What do you enjoy?',
    ])
    expect(reply.picker).toMatchObject({ field: 'interests' })
  }
})

it('goes on to the bio when only optional details are left to skip', async () => {
  await saveRequiredAnswers('user-1')
  await updateProfile('user-1', { whyDateNow: null })
  const { toolResults } = await talk(
    'I feel ready. I said not now, skip all optional. No more',
    [
      [saveAndAsk('interests', ['whyDateNow', 'I feel ready', 'I feel ready'])],
      'Let me write your bio.',
      [['no_picker', {}]],
    ],
  )
  expect(toolResults).toContain('"saved":["whyDateNow"]')
  expect(toolResults).not.toContain('asking for this one detail')
})
