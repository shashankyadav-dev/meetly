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
import {
  containsWords,
  createProfileTools,
} from '../../src/services/profileTools.ts'
import { requiredAnswers, saveRequiredAnswers } from '../helpers/profileAnswers.ts'
import { createMemoryStorage } from '../helpers/memoryStorage.ts'
import { useTestDatabase } from '../helpers/testDatabase.ts'

type Result = Awaited<ReturnType<MockLanguageModelV4['doGenerate']>>
type Call = [toolName: string, input: Record<string, unknown>]
/** One model step: tool calls, or the text that ends the reply. */
type Step = Call[] | string

useTestDatabase()
beforeEach(() => {
  vi.restoreAllMocks()
})

const toResult = (step: Step): Result => ({
  content:
    typeof step === 'string'
      ? [{ type: 'text', text: step }]
      : step.map(([toolName, input], index) => ({
          type: 'tool-call',
          toolCallId: `${toolName}-${index}`,
          toolName,
          input: JSON.stringify(input),
        })),
  finishReason: {
    unified: typeof step === 'string' ? 'stop' : 'tool-calls',
    raw: undefined,
  },
  usage: {
    inputTokens: {
      total: 1,
      noCache: 1,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  },
  warnings: [],
})

function createModel(steps: Step[]) {
  const remaining = [...steps]
  return new MockLanguageModelV4({
    doGenerate: async () => toResult(remaining.shift() ?? 'Done.'),
  })
}

/** Lets the scripted model answer, with the real tools and database. */
async function talk(
  /** Null when the user has just opened the chat. */
  latest: string | null,
  steps: Step[],
  { userId = 'user-1', lastReply = '' } = {},
) {
  const model = createModel(steps)
  const messages: ConversationMessage[] = [
    ...(lastReply ? [{ role: 'assistant' as const, content: lastReply }] : []),
    ...(latest === null ? [] : [{ role: 'user' as const, content: latest }]),
  ]
  const reply = await createReplyGenerator({
    model,
    createTools: createProfileTools,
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

it('answers an unrelated question without touching the profile', async () => {
  const { reply } = await talk('What is the capital of Australia?', [
    'Canberra. So, what is your name?',
    [['no_picker', {}]],
  ])
  expect(reply.text).toContain('Canberra')
  expect(reply.picker).toBeNull()
  expect(await UserProfileModel.countDocuments()).toBe(0)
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
  expect(offeredTools).toEqual([7, 7, 7, 7, 7, 0])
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
  const { reply, model } = await talk('What is the capital of Australia?', [
    'Canberra. Now, when were you born?',
    [['show_picker', { field: 'dateOfBirth' }]],
  ])
  expect(reply).toMatchObject({
    text: 'Canberra. Now, when were you born?',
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
    [['suggest_bio', { text: BIO }]],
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
        ['suggest_bio', { text: BIO }],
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
    [['suggest_bio', { text: BIO }]],
    `How about: ${BIO}`,
  ])
  const [instructions] = model.doGenerateCalls[0]?.prompt ?? []
  expect(JSON.stringify(instructions)).toMatch(/Nurse.*photo/)
  expect(reply.bio).toEqual({ text: BIO, maxLength: 500 })
  expect(reply.picker).toBeNull()
})

it('suggests no bio before every other required detail is there', async () => {
  const { photos: _photos, ...answers } = requiredAnswers
  await updateProfile('user-1', answers)
  const { reply, toolResults } = await talk('Write my bio', [
    [['suggest_bio', { text: BIO }]],
    'Photos first.',
  ])
  expect(toolResults).toContain('Ask for these first: Profile photos')
  expect(reply.bio).toBeNull()
  expect((await getProfileStatus('user-1')).bio.status).toBe('missing')
})

it('takes a bio the user wrote at any time, but still asks for approval', async () => {
  const { reply } = await talk(`My bio is: ${BIO}`, [
    [['suggest_bio', { text: BIO }]],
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
    [[['suggest_bio', { text: 'Chess first, hills later.' }]], 'And this?'],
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
    JSON.stringify(model.doGenerateCalls[0]?.prompt[1])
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
  const model = createModel(steps)
  const server = createApp({
    frontendOrigin: 'http://localhost:5173',
    verifyToken: async (uid) => ({ uid, email: null }),
    photoStorage: createMemoryStorage(),
    ratePhoto: vi.fn(),
    generateReply: createReplyGenerator({
      model,
      createTools: createProfileTools,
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
