import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { HttpError } from '../lib/HttpError.ts'
import type { FindPlaces } from '../lib/places.ts'
import { containsWords, toWords } from '../lib/words.ts'
import { isTooYoung } from '../schemas/profileAnswer.ts'
import type { ProfileRequirement } from '../schemas/profileRequirement.ts'
import {
  approveBio,
  checkProfileCompletion,
  getProfileStatus,
  suggestBio,
  updateProfile,
  type ProfileStatus,
} from './profile.ts'
import { choosePlace, describePlace } from './places.ts'
import { isHarmless } from './scopePolicy.ts'
import { getActiveRequirements } from './profileRequirements.ts'

/** What the client can show for an answer, and the tool that asks for it. */
const INPUT_TOOLS = {
  date_picker: 'show_picker',
  location_picker: 'show_picker',
  photo_upload: 'show_picker',
  single_select: 'show_options',
  multi_select: 'show_options',
} as const
type PickerMethod = keyof typeof INPUT_TOOLS
type InputTool = (typeof INPUT_TOOLS)[PickerMethod]

/** Asks the client to show a picker or options, whose answer it saves itself. */
export interface PickerRequest {
  field: string
  label: string
  inputMethod: PickerMethod
  /** From MongoDB, including the choices to show as options. */
  validation: ProfileRequirement['validation']
  /** What to search for in a location picker, from what the user has said. */
  place?: string
}

/** A suggested bio, for the client to offer approval, editing or another one. */
export interface BioReview {
  text: string
  maxLength: number
}

/** What the tools did during one reply. */
export interface ToolOutcome {
  picker: PickerRequest | null
  /** A bio the user has to see before approving it. */
  bioToShow: string | null
  /**
   * The user wants to stay with another topic, so this reply asks for nothing.
   * Never stored: the next message decides again, from the conversation.
   */
  isPaused: boolean
  /** The picker is shown, but the latest message may contain unsaved answers. */
  canStillSave: boolean
  /**
   * Replaces the reply while the user counts as too young. Not stored: it holds
   * as long as Priya's previous message says so, until a valid date is saved.
   */
  stopMessage: string | null
}

export interface ProfileToolset {
  /** The profile as it is before the reply, for the instructions. */
  profileSummary: string
  tools: ToolSet
  outcome: ToolOutcome
  /**
   * Tools to decide whether a finished message needs a picker after all. Null
   * if one is shown already, if onboarding is paused, or if no detail with a
   * picker is missing.
   */
  createPickerCheck: () => Promise<ToolSet | null>
  /** The message to send instead, if the model stopped in its own words. */
  findStopMessage: (reply: string) => string | null
  /** A bio the reply asks about without showing it. */
  findUnshownBio: (reply: string) => Promise<string | null>
  /** The bio the user has to decide on, if the reply shows one. */
  findBioReview: (reply: string) => Promise<BioReview | null>
  /** Whether anything has been saved before this reply. */
  hasStarted: boolean
  /** Whether nothing required was missing before this reply. */
  isComplete: boolean
}

const isPickerMethod = (method: string): method is PickerMethod =>
  Object.hasOwn(INPUT_TOOLS, method)

const placeSchema = z
  .string()
  .default('')
  .describe(
    'Only for the location: the town or city where the user has said they live, anywhere in the conversation, without a full address and with obvious typos corrected. The picker then opens with it. Empty if they have not said it. Never guess.',
  )
const MAX_PLACE_LENGTH = 100

const placeNameSchema = z.object({ name: z.string(), region: z.string() })

/** Priya would have to make up coordinates or photo IDs. */
const needsPicker = ({ dataType }: { dataType: string }) =>
  dataType === 'location' || dataType === 'photos'

/** What Priya has to know to ask for an answer and to recognise one. */
function describeRequirement(requirement: ProfileStatus['missing'][number]) {
  const { field, label, description, dataType, isRequired, validation } =
    requirement
  return {
    field,
    label,
    description,
    isRequired,
    ...('choices' in validation && {
      choices: validation.choices.map((choice) => choice.label),
      acceptsOwnWords: validation.allowCustom,
      acceptsSeveral: dataType === 'choices',
    }),
    ...(isPickerMethod(requirement.inputMethod) && {
      askWith: INPUT_TOOLS[requirement.inputMethod],
    }),
    ...(dataType === 'bio' && { askWith: 'suggest_bio' }),
  }
}

/** Leaves out coordinates and photo IDs, which are no use to Priya. */
function describeValue(value: unknown, dataType?: string): unknown {
  if (dataType === 'photos' && Array.isArray(value)) {
    return `${value.length} added`
  }
  return typeof value === 'object' && value !== null && 'name' in value
    ? value.name
    : value
}

const describeStatus = (status: ProfileStatus) => ({
  isComplete: status.isComplete,
  completed: status.completed.map(({ field, value, dataType }) => ({
    field,
    value: describeValue(value, dataType),
  })),
  missing: status.missing.map(describeRequirement),
  invalid: status.invalid.map((item) => ({
    ...describeRequirement(item),
    problem: item.problem,
  })),
  bio: status.bio,
})

/** An answer in words the user knows, such as "Habits: Neither". */
function describeAnswer({
  label,
  value,
  dataType,
  validation,
}: ProfileStatus['completed'][number]): string {
  const choices = 'choices' in validation ? validation.choices : []
  const described = describeValue(value, dataType)
  const values = (Array.isArray(described) ? described : [described]).map(
    (item) => choices.find((choice) => choice.value === item)?.label ?? item,
  )
  return `${label}: ${values.join(', ')}`
}

/** Models mix up "a" and ["a"], which the validation rightly tells apart. */
function matchListType(
  requirement: ProfileRequirement | undefined,
  value: string | string[] | null,
): string | string[] | null {
  if (requirement?.dataType === 'choices') {
    return typeof value === 'string' ? [value] : value
  }
  return Array.isArray(value) && value.length === 1 ? (value[0] ?? null) : value
}

/** Reports failures to the model, which must not mistake them for success. */
async function runTool<T>(name: string, action: () => Promise<T>) {
  try {
    return await action()
  } catch (error) {
    if (error instanceof HttpError) return { error: error.message }
    console.error(
      `Tool ${name} failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    )
    return {
      error:
        'Technical problem. Nothing is confirmed as saved. Tell the user and suggest trying again later.',
    }
  }
}

const PAUSED =
  'Not now: this reply stays with the topic of the user. Reply to that only, and ask for this once they are done.'

// Also with typos such as "otional".
const SKIPS_OPTIONAL =
  /\bskip\b[^.!?\n]*\b(o\w*t\w*n\w*l\w*|all|everything|(the )?rest)\b|\b(no|without)( more)? o\w*t\w*n\w*l\b/i
const KEEPS_OPTIONAL = /\b(not|don.?t|never)\s+skip\b/i

const skipsAllOptional = (message: string) =>
  SKIPS_OPTIONAL.test(message) && !KEEPS_OPTIONAL.test(message)

/** Words with which users skip a detail or leave it for later. */
const PUT_OFF = /\b(skip|later|not now|no|nope|nah|pass|rather not|don.?t want)\b/i

const PHOTO = /\b(photos?|images?|imgs?|pics?|pictures?|selfies?)\b/i
// Also with typos such as "uploded".
const ADDS = /\b(up\w*lo\w*d\w*|add(ing|ed)?|send(ing)?|sent|shar(e|ed|ing)|attach(ed|ing)?)\b/i
const HAS_ADDED = /\b(up\w*lo\w*ded|added|sent|shared|attached|done)\b/i
const ASKS_OR_REFUSES =
  /\?|^\s*(how|why|what|where|when|can|could|do|does|is|are|should)\b|\b(not|never|cannot|(can|don|didn|couldn|won).?t)\b/i

/** Whether the user says that they add a photo now, or have just done it. */
function readPhotoClaim(message: string, lastReply: string) {
  if (ASKS_OR_REFUSES.test(message) || PUT_OFF.test(message)) return null
  // "Done" is about photos only if Priya has just asked for them.
  const isAnswer = PHOTO.test(lastReply) && HAS_ADDED.test(message)
  if (!isAnswer && !(PHOTO.test(message) && ADDS.test(message))) return null
  return HAS_ADDED.test(message) ? 'has_added' : 'wants_to_add'
}

const withoutQuestions = (text: string) => text.replace(/[^.!?\n]*\?/g, ' ')

/** Replies that move a conversation on, but are valid text for a name. */
const FILLERS = new Set(
  'done,ok,okay,k,yes,yeah,yep,yup,sure,no,nope,nah,next,continue,go on,go ahead,skip,not now,later,good,great,nice,cool,fine,thanks,thank you,got it,hi,hello,hey'.split(
    ',',
  ),
)

/**
 * Whether a text answer is only a filler, such as "done". It counts as an
 * answer if the user says more, such as "My name is Done".
 */
const isFiller = (value: unknown, latestMessage: string) =>
  typeof value === 'string' &&
  FILLERS.has(toWords(value)) &&
  toWords(latestMessage) === toWords(value)

/** Starts of the longer words, so that "workin" and "working" match. */
function toStems(text: string): string[] {
  const words = toWords(text).split(' ').filter(Boolean)
  const long = words.filter((word) => word.length >= 4)
  return (long.length > 0 ? long : words).map((word) => word.slice(0, 4))
}

/** Whether a text shares a word with what was said, and is not made up. */
function sharesWords(value: unknown, said: string[]): boolean {
  if (typeof value !== 'string') return true
  const known = new Set(
    said.flatMap((text) => toWords(text).split(' ')).map((word) => word.slice(0, 4)),
  )
  return toStems(value).some((stem) => known.has(stem))
}

/** Whether a date such as 03/04/2001 could be in March or in April. */
function isAmbiguousDate(text: string): boolean {
  const [, first, second] =
    /\b(\d{1,2})[/.\- ](\d{1,2})[/.\- ]\d{2,4}\b/.exec(text) ?? []
  return (
    first !== undefined &&
    second !== undefined &&
    Number(first) <= 12 &&
    Number(second) <= 12 &&
    Number(first) !== Number(second)
  )
}

/**
 * The part of an ISO date that the sources do not mention. Models fill such
 * gaps with a guess, which would also get around the minimum age.
 */
function findGuessedPart(date: unknown, sources: string[]) {
  const [, year, day] =
    (typeof date === 'string' && /^(\d{4})-\d{2}-(\d{2})$/.exec(date)) || []
  // Other formats are left to the validation.
  if (!year || !day) return null
  const numbers = (sources.join(' ').match(/\d+/g) ?? []).map(Number)
  if (!numbers.includes(Number(year))) return 'year'
  return numbers.includes(Number(day)) ? null : 'day'
}

/** Also how a stopped conversation is recognised in the next request. */
const STOP_MARKER = 'I can’t go on with your profile'

const createStopMessage = (minAge: number, refused?: string) =>
  `${refused ? `${refused} isn’t allowed. You` : 'You'} must be at least ${minAge} to use Meetly, so ${STOP_MARKER}. If that was a typo, tell me your full date of birth, for example 22 June 2000.`

/**
 * What to refuse in a date of birth that makes the user too young. A year alone
 * is enough if nobody born in it is old enough.
 */
function findTooRecent(
  date: unknown,
  minAge: number,
  isCertain: boolean,
): string | null {
  if (typeof date !== 'string') return null
  const year = date.slice(0, 4)
  if (isTooYoung(`${year}-01-01`, minAge)) return `The year ${year}`
  return isCertain && isTooYoung(date, minAge) ? 'That date of birth' : null
}

export interface ToolContext {
  /** From the verified token. */
  userId: string
  /** Priya's message that the user is answering. */
  lastReply: string
  /** What the user has written since. */
  latestMessage: string
  /** Everything the user has written in this conversation. */
  userMessages: string[]
  /** Decided by the scope check: this reply must not turn to the profile. */
  staysWithMeetly?: boolean
}

/**
 * Tools for one reply to one user. The user ID comes from the verified token
 * and is no tool input, so the model can neither see nor choose it.
 */
export async function createProfileTools(
  {
    userId,
    lastReply,
    latestMessage,
    userMessages,
    staysWithMeetly = false,
  }: ToolContext,
  /** Without it, every typed place has to be confirmed in the picker. */
  findPlaces: FindPlaces = async () => [],
): Promise<ProfileToolset> {
  const isSkippingOptional = userMessages.some(skipsAllOptional)
  /** Skipped, unless the latest message brings up this very detail again. */
  const isSkipped = ({
    isRequired,
    label,
  }: Pick<ProfileRequirement, 'isRequired' | 'label'>) =>
    isSkippingOptional &&
    !isRequired &&
    (PUT_OFF.test(latestMessage) ||
      !toWords(label)
        .split(' ')
        .some((word) => containsWords(latestMessage, word)))
  /** Priya asks for whatever she sees is missing, so she does not see these. */
  const withoutSkipped = (status: ProfileStatus): ProfileStatus => ({
    ...status,
    missing: status.missing.filter((item) => !isSkipped(item)),
  })
  const getStatus = async () => withoutSkipped(await getProfileStatus(userId))

  const [requirements, initialStatus] = await Promise.all([
    getActiveRequirements(),
    getStatus(),
  ])
  const findRequirement = (field: string) =>
    requirements.find((requirement) => requirement.field === field)

  const { suggestion } = initialStatus.bio
  // Someone who comes back in the middle of the review has to see the bio again.
  const isReturning = lastReply === '' && latestMessage === ''
  const outcome: ToolOutcome = {
    picker: null,
    bioToShow: isReturning ? suggestion : null,
    isPaused: staysWithMeetly,
    canStillSave: false,
    stopMessage: null,
  }
  const birthRequirement = requirements.find(
    ({ dataType }) => dataType === 'date_of_birth',
  )
  if (
    birthRequirement?.dataType === 'date_of_birth' &&
    containsWords(lastReply, STOP_MARKER)
  ) {
    const savedDate = initialStatus.completed.find(
      ({ field }) => field === birthRequirement.field,
    )?.value
    // Priya would not save again what the profile already says.
    const isConfirmed =
      savedDate !== undefined &&
      findGuessedPart(savedDate, [latestMessage]) !== 'year'
    if (!isConfirmed) {
      outcome.stopMessage = createStopMessage(birthRequirement.validation.minAge)
    }
  }
  const writableFields = requirements
    .filter(({ dataType }) => dataType !== 'bio')
    .filter(({ dataType }) => dataType !== 'photos')
    .map(describeRequirement)

  /** Whether the message only names the saved place, as after a pick. */
  const isPickedPlace = (value: unknown) => {
    const place = placeNameSchema.safeParse(value)
    return (
      place.success && containsWords(describePlace(place.data), latestMessage)
    )
  }

  /** Null if the search does not work, so that the picker can take over. */
  const lookUpPlace = async (query: string) => {
    try {
      const places = await findPlaces(query)
      // The search knows no neighbourhoods: "Koramangala, Bangalore".
      const city = query.split(',').slice(1).join(',').trim()
      return places.length === 0 && city
        ? choosePlace(city, await findPlaces(city))
        : choosePlace(query, places)
    } catch (error) {
      // The messages of lib/places.ts never contain the place.
      console.error(
        `Place search failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      )
      return null
    }
  }

  /**
   * The detail that comes next in the order of the requirements. Null once the
   * user has put something off: then only Priya can tell what to come back to.
   */
  const findNextInOrder = ({ missing, invalid }: ProfileStatus) =>
    userMessages.some(
      (message) => PUT_OFF.test(message) && !skipsAllOptional(message),
    )
      ? null
      : ([...invalid, ...missing]
          .filter(({ dataType }) => dataType !== 'bio')
          .sort((a, b) => orderOf(a.field) - orderOf(b.field))[0] ?? null)
  const orderOf = (field: string) =>
    requirements.findIndex((item) => item.field === field)

  const describeWithNext = (status: ProfileStatus) => {
    const next = status.isComplete ? null : findNextInOrder(status)
    return { ...(next && { askNext: next.field }), ...describeStatus(status) }
  }

  let mentionedPlace = ''
  let hasTriedToSave = false
  const setPlace = (place: string) => {
    mentionedPlace = place.trim().slice(0, MAX_PLACE_LENGTH) || mentionedPlace
    if (mentionedPlace && outcome.picker?.inputMethod === 'location_picker') {
      outcome.picker = { ...outcome.picker, place: mentionedPlace }
    }
  }

  const showInput = (toolName: InputTool, field: string) =>
    runTool(toolName, async () => {
      const requirement = findRequirement(field)
      if (
        !requirement ||
        !isPickerMethod(requirement.inputMethod) ||
        INPUT_TOOLS[requirement.inputMethod] !== toolName
      ) {
        return { error: `${toolName} does not work for "${field}".` }
      }
      if (outcome.isPaused) return { error: PAUSED }
      if (outcome.picker?.place && outcome.picker.field !== field) {
        return {
          error: `Not shown: first the user has to confirm "${outcome.picker.place}" in the location picker. Ask for that only.`,
        }
      }
      if (outcome.bioToShow !== null) {
        return { error: 'First let the user decide on the bio.' }
      }
      if (isSkipped(requirement)) {
        const status = await getStatus()
        const next = findNextInOrder(status) ?? status.missing[0]
        return {
          error: `Not shown: the user skips all optional details. ${next ? `Go on with: ${next.label}` : 'Ask for none of them'}.`,
        }
      }
      const { label, inputMethod } = requirement
      let { validation } = requirement
      if (requirement.dataType === 'photos') {
        // New photos are added to those already in the profile.
        const { completed, invalid } = await getStatus()
        const photos = [...completed, ...invalid].find(
          (item) => item.field === field,
        )?.value
        const count = Array.isArray(photos) ? photos.length : 0
        const maxItems = requirement.validation.maxItems - count
        if (maxItems < 1) {
          return { error: `The profile already has all ${count} photos.` }
        }
        validation = { ...requirement.validation, maxItems }
      }
      outcome.picker = {
        field,
        label,
        inputMethod,
        validation,
        ...(mentionedPlace &&
          inputMethod === 'location_picker' && { place: mentionedPlace }),
      }
      return {
        shown: true,
        next: 'Write your message now. If the user asked something, answer that completely first. If they told you something, take it up in a few words. End by asking for this one detail. It is not saved yet.',
      }
    })

  /**
   * Leads from the answer to an unrelated question back to the profile. Only
   * required details are worth that: optional ones would never stop.
   */
  const returnToProfile = async (nextField: string) => {
    const { missing, invalid } = await getStatus()
    const needed = [...missing, ...invalid]
    if (!needed.some(({ isRequired }) => isRequired)) {
      outcome.isPaused = true
      outcome.picker = null
      return {
        paused: true,
        next: 'The profile is complete, so there is nothing to return to. Save profile answers from the latest message first, if there are any. Then write only the complete answer, or what you offered, and end with a statement. Ask for no profile detail, also not for an optional one, and do not announce to come back to the profile.',
      }
    }
    // Someone who has just named their town only has to confirm it. After "Not
    // now", the text of the skip button, it is not brought up again here.
    const isPlaceNext = mentionedPlace !== '' && !userMessages.includes('Not now')
    const next =
      needed.find(({ dataType }) => isPlaceNext && dataType === 'location') ??
      needed.find(({ field }) => field === nextField) ??
      needed.find(({ isRequired }) => isRequired)
    const instruction =
      'Save profile answers from the latest message first, if there are any. Then write one message that starts with the complete answer, or with what you offered.'
    if (!next) return { paused: false, next: instruction }

    if (isPickerMethod(next.inputMethod)) {
      const shown = await showInput(INPUT_TOOLS[next.inputMethod], next.field)
      if ('error' in shown) return shown
      outcome.canStillSave = true
    }
    return {
      paused: false,
      next: `${instruction} It has to end with ${
        next.dataType === 'bio'
          ? 'the bio for the user to decide on: the waiting suggestion, or a new one from suggest_bio'
          : mentionedPlace && next.dataType === 'location'
            ? `asking the user to choose ${mentionedPlace} in the location picker. But if the latest message says that they live there, save it with update_profile first, which makes the picker unnecessary`
            : `your question for this detail: ${next.label}`
      }.`,
    }
  }

  /** Priya only names the detail. What the user sees comes from MongoDB. */
  const createInputTool = (toolName: InputTool, description: string) => {
    const fields = requirements
      .filter(
        ({ inputMethod }) =>
          isPickerMethod(inputMethod) && INPUT_TOOLS[inputMethod] === toolName,
      )
      .map(({ field }) => field)
    return tool({
      description: `${description} If the latest message tells anything for the profile, call update_profile before this. It saves the answer itself. For the fields: ${fields.join(', ')}`,
      inputSchema: z.object({ field: z.string(), place: placeSchema }),
      execute: async ({ field, place }) => {
        setPlace(place)
        if (!latestMessage && !outcome.isPaused && outcome.bioToShow === null) {
          const first = findNextInOrder(initialStatus)
          if (first && first.field !== field) {
            return {
              error: `Not shown: ${first.label} comes first. Ask for that.`,
            }
          }
        }
        const shown = await showInput(toolName, field)
        const hasNothingToSave =
          hasTriedToSave || !latestMessage || isHarmless(latestMessage)
        if ('error' in shown || hasNothingToSave) return shown
        // Models often ask on without saving, and the answer would be lost.
        outcome.canStillSave = true
        return {
          ...shown,
          next: `You have not saved anything from the latest message yet. If it contains profile answers, save them all with update_profile first. ${shown.next}`,
        }
      },
    })
  }

  const tools = {
    pause_onboarding: tool({
      description:
        'Call this first whenever the latest message is about something other than the profile, which can only be Meetly or a topic approved in your instructions. The reason decides whether this one reply stays with that topic or returns to the profile at its end. Do not call it when the user is done with the topic or wants to continue, or for a question about a detail you need. It changes nothing in the profile.',
      inputSchema: z.object({
        reason: z
          .enum([
            'asks_for_more',
            'accepts_offer',
            'need_to_ask_back',
            'new_question',
          ])
          .describe(
            'new_question: a topic your previous message was not about. asks_for_more: the user asks in their own words for more of what your previous message was about. accepts_offer: the user only agrees to something you offered or suggested, for example with "yes". need_to_ask_back: you cannot answer yet, because the user left out something you need, such as which part of Meetly they mean.',
          ),
        quote: z
          .string()
          .describe(
            'For asks_for_more: the exact words of your previous message about this topic, not from a question in it. Otherwise empty.',
          ),
        nextField: z
          .string()
          .describe(
            'For new_question and accepts_offer: the missing field to ask for after the answer, required ones first, and none that the message already answers or the user has just put off. Otherwise empty.',
          ),
        place: placeSchema,
      }),
      execute: ({ reason, quote, nextField, place }) =>
        runTool('pause_onboarding', async () => {
          setPlace(place)
          if (latestMessage === '') {
            return { error: 'The user has not said anything yet.' }
          }
          if (outcome.bioToShow !== null) {
            return { error: 'First let the user decide on the bio.' }
          }
          // Models like to take any question for a reason to stay off the
          // profile, so a follow-up has to follow up on something. An offer
          // does not count: each "yes" to one would bring the next offer.
          const isFollowUp =
            reason === 'asks_for_more' &&
            containsWords(withoutQuestions(lastReply), quote)
          if (
            !staysWithMeetly &&
            !isFollowUp &&
            reason !== 'need_to_ask_back'
          ) {
            return returnToProfile(nextField)
          }
          outcome.isPaused = true
          // It may have been requested in the same step.
          outcome.picker = null
          return {
            paused: true,
            next: 'If the latest message also states an answer to a profile field, such as their job, save it with update_profile now. Then reply to what the user said. Ask for no profile detail, do not mention the profile, and ask something back only if you cannot answer without it. Otherwise end with a statement: never offer or suggest what could come next. Everything missing stays missing. If it is about Meetly, make nothing up: say so when you do not know.',
          }
        }),
    }),

    get_profile_status: tool({
      description:
        'Get the profile of the user: completed answers, missing and invalid details, and the bio.',
      inputSchema: z.object({}),
      execute: () =>
        runTool('get_profile_status', async () =>
          describeStatus(await getStatus()),
        ),
    }),

    update_profile: tool({
      description: `Save or correct the answers in the user's latest message, all together. Leave out answers from earlier messages, unless the latest one completes them, such as a year after a day and month. Returns what was saved and what was rejected with the reason. Dates as YYYY-MM-DD. The location as the town or city, not the neighbourhood, with obvious typos corrected, followed by a comma and the state or country if the user has named one. Fields: ${JSON.stringify(writableFields)}`,
      inputSchema: z.object({
        answers: z
          .array(
            z.object({
              field: z.string(),
              value: z
                .union([z.string(), z.array(z.string())])
                .nullable()
                .describe('A list for several choices. null removes the answer.'),
              quote: z
                .string()
                .describe(
                  "The user's exact words in the latest message that give or complete this answer.",
                ),
            }),
          )
          .min(1),
        // Saves a whole request compared with a call of its own.
        nextField: z
          .string()
          .default('')
          .describe(
            'The missing detail your message will ask for next, in the order of the list. Its picker or options are then shown at once, without another call. Empty if you want to stay with this answer, clear up a contradiction or suggest the bio, if the user has asked something, or if nothing required is missing.',
          ),
      }),
      execute: ({ answers, nextField }) =>
        runTool('update_profile', async () => {
          hasTriedToSave = true
          const { completed } = await getStatus()
          const updates: Record<string, unknown> = {}
          const refused: { field: string; problem: string }[] = []
          let isPlaceOpen = false
          let placeOptions: string[] = []
          let savedPlace = ''

          for (const { field, value, quote } of answers) {
            const requirement = findRequirement(field)
            const current = completed.find((item) => item.field === field)
            const currentValue = JSON.stringify(
              describeValue(current?.value, current?.dataType),
            )
            // Priya may have asked "Do you mean 2001?", and a correction may
            // name only the part that changes.
            const guessedPart =
              requirement?.dataType === 'date_of_birth'
                ? findGuessedPart(matchListType(requirement, value), [
                    ...userMessages,
                    lastReply,
                    currentValue ?? '',
                  ])
                : null

            // Without a number, the date is from an earlier message.
            if (
              requirement?.dataType === 'date_of_birth' &&
              guessedPart !== 'year' &&
              /\d/.test(latestMessage)
            ) {
              const { minAge } = requirement.validation
              const tooRecent = findTooRecent(
                matchListType(requirement, value),
                minAge,
                guessedPart === null && !isAmbiguousDate(latestMessage),
              )
              if (tooRecent) {
                outcome.stopMessage = createStopMessage(minAge, tooRecent)
                return { error: outcome.stopMessage }
              }
            }

            if (
              outcome.stopMessage !== null &&
              requirement?.dataType !== 'date_of_birth'
            ) {
              const problem =
                'Not saved: first the user has to give a valid date of birth. Save this again after that.'
              refused.push({ field, problem })
            } else if (requirement && needsPicker(requirement)) {
              if (
                requirement.dataType === 'location' &&
                typeof value === 'string' &&
                containsWords(latestMessage, quote) &&
                !isPickedPlace(current?.value)
              ) {
                setPlace(value)
                const found = await lookUpPlace(mentionedPlace)
                if (found && 'place' in found) {
                  const { size: _size, ...place } = found.place
                  updates[field] = place
                  savedPlace = describePlace(place)
                  continue
                }
                placeOptions = found?.options ?? []
                // Left to the model, it often says "saved" and moves on.
                const shown = await showInput('show_picker', field)
                if ('shown' in shown) {
                  refused.push({ field, problem: 'Not saved yet.' })
                  isPlaceOpen = true
                  continue
                }
              }
              const problem = current
                ? `Unchanged, it stays ${currentValue}.`
                : 'Not saved. Call show_picker now, so the user can save it.'
              refused.push({ field, problem })
            } else if (
              requirement?.dataType === 'text' &&
              isFiller(matchListType(requirement, value), latestMessage)
            ) {
              const problem = `Not saved: "${latestMessage}" does not answer this. Ask for it again in a friendly way.`
              refused.push({ field, problem })
            } else if (
              requirement?.dataType === 'date_of_birth' &&
              value !== null &&
              isAmbiguousDate(latestMessage)
            ) {
              const problem =
                'Not saved: day and month could be mixed up. Ask only which of the two dates is meant, naming the months.'
              refused.push({ field, problem })
            } else if (guessedPart) {
              const problem = `Not saved: the user has not told the ${guessedPart}, written in digits. Never guess it. Ask for the ${guessedPart} now, before any other detail.`
              refused.push({ field, problem })
            } else if (current && !containsWords(latestMessage, quote)) {
              // Models like to save the whole conversation again, which would
              // undo what has been changed since.
              const problem = `Unchanged, it stays ${currentValue}: the latest message says nothing about it.`
              refused.push({ field, problem })
            } else if (
              requirement &&
              !current &&
              value !== null &&
              requirement.dataType !== 'date_of_birth' &&
              !userMessages.some((message) => containsWords(message, quote))
            ) {
              const problem =
                'Not saved: the user has not written this quote. Never guess an answer. Save only what they have said, with their exact words as the quote.'
              refused.push({ field, problem })
            } else if (
              requirement?.dataType === 'text' &&
              // The previous message counts for a "yes" to what it suggests.
              !sharesWords(matchListType(requirement, value), [
                ...userMessages,
                lastReply,
              ])
            ) {
              const problem =
                'Not saved: these are not the words of the user. If they have answered this, save it in their own words. Otherwise ask for it when it fits.'
              refused.push({ field, problem })
            } else {
              updates[field] = matchListType(requirement, value)
            }
          }

          const result = await updateProfile(userId, updates)
          const { saved, rejected } = result
          const status = withoutSkipped(result.status)
          if (
            birthRequirement &&
            saved.includes(birthRequirement.field) &&
            updates[birthRequirement.field] !== null
          ) {
            outcome.stopMessage = null
          }
          // Nobody has to pick what they have just written.
          if (outcome.picker && saved.includes(outcome.picker.field)) {
            outcome.picker = null
          }
          if (savedPlace) mentionedPlace = ''
          const savedAnswers = status.completed
            .filter(({ field }) => saved.includes(field))
            .map(describeAnswer)
            .join('; ')
          const isCorrection = completed.some(({ field }) =>
            saved.includes(field),
          )
          const needsUser =
            isPlaceOpen ||
            rejected.length > 0 ||
            refused.some(
              ({ field }) => !completed.some((item) => item.field === field),
            )
          const canMoveOn =
            saved.length > 0 &&
            !needsUser &&
            !status.isComplete &&
            !outcome.picker &&
            outcome.stopMessage === null &&
            !outcome.isPaused
          const wanted = canMoveOn
            ? [...result.status.missing, ...status.invalid].find(
                ({ field, dataType }) => field === nextField && dataType !== 'bio',
              )
            : undefined
          const next =
            wanted &&
            (findNextInOrder(status) ??
              (isSkipped(wanted)
                ? status.missing.find(({ dataType }) => dataType !== 'bio')
                : wanted))
          if (next && isPickerMethod(next.inputMethod)) {
            await showInput(INPUT_TOOLS[next.inputMethod], next.field)
          }
          // Refused, for example while a bio waits for a decision.
          const isNextRefused =
            next && isPickerMethod(next.inputMethod) && !outcome.picker
          const nextLabel =
            outcome.picker?.label ?? (isNextRefused ? undefined : next?.label)
          // Otherwise Priya asks on, even for what she has just saved.
          const afterSaving = nextLabel
            ? `Then write your message and end by asking for this one detail: ${nextLabel}.`
            : status.isComplete
            ? 'Nothing required is missing: ask for another detail only if the user has asked to add more, and never for one listed as completed.'
            : 'Then go on as in a conversation: with the detail named as askNext, or the next one in the list if the user has put that off, making the call named in its askWith before, or with one small follow-up if your instructions allow it here.'
          return {
            ...(saved.length > 0 && {
              next: `Saved: ${savedAnswers}. React to what it says about the user in your own words, so that they notice if you got it wrong, and do not report it like a form. If the user asked something, answer that first. ${afterSaving}`,
            }),
            ...((status.isComplete || isCorrection) &&
              saved.length > 0 && {
                next: `Say in a few words what the profile says now, so that the user can correct it: ${savedAnswers || 'the answer is removed'}. It may be another detail than you asked for. ${afterSaving}`,
              }),
            // First, because it replaces what an earlier result said.
            ...(savedPlace && {
              next: `The location is saved as ${savedPlace}. Name it in your message, so that the user can correct it. If the user asked something, answer that first. ${afterSaving}`,
            }),
            ...(isPlaceOpen && {
              next: `The location is NOT saved. Never write that it is saved, noted, set or updated${saved.length > 0 ? '; only the other answers are saved' : ''}. The location picker is open with a search for "${mentionedPlace}". Ask nothing else, also if your previous message or an earlier tool result was about another detail. If the user asked something, answer that first. Then end by asking ${placeOptions.length > 1 ? `which one the user means: ${placeOptions.join('; ')}. They can choose it in the picker or write it` : `the user to choose ${mentionedPlace} in the picker, because you could not find it for certain`}.`,
            }),
            saved,
            rejected: [...rejected, ...refused],
            // Of no use once the next question is settled.
            ...(!nextLabel && { profile: describeWithNext(status) }),
          }
        }),
    }),

    check_profile_completion: tool({
      description:
        'Check whether everything required is there. The only proof that the profile is complete.',
      inputSchema: z.object({}),
      execute: () =>
        runTool('check_profile_completion', async () => ({
          isComplete: await checkProfileCompletion(userId),
        })),
    }),

    show_picker: createInputTool(
      'show_picker',
      'Show the user a picker for one detail, together with your next message. Without this call the user sees no picker.',
    ),

    show_options: createInputTool(
      'show_options',
      'Show the user the choices of one detail as buttons, together with your next message. Without this call the user sees no choices.',
    ),

    suggest_bio: tool({
      description:
        'Store a bio for the user to decide on, written in the first person from their answers, or their own wording. Needed for every new version, before you show it. Then show it word for word and ask whether to use it. Refused while other required details are missing, unless the user wrote the text.',
      inputSchema: z.object({
        // Asked for on its own, because the model otherwise writes a bio that
        // merges both answers.
        contradiction: z
          .string()
          .nullable()
          .describe(
            'Compare the saved answers first, above all why the user dates now with the kind of relationship they want. Two that cannot both be true, such as something casual and dating to get married, go here in a few words. null if there are none, or if the user has already explained in this chat how both fit.',
          ),
        text: z.string(),
      }),
      execute: ({ contradiction, text }) =>
        runTool('suggest_bio', async () => {
          const isOwnText = containsWords(latestMessage, text)
          if (outcome.isPaused && !isOwnText) return { error: PAUSED }
          if (contradiction && !isOwnText) {
            return {
              error: `Not possible yet, two answers contradict each other: ${contradiction}. Ask the user which one is right, and write no bio in this reply.`,
            }
          }
          const { missing, invalid } = await getStatus()
          const needed = [...missing, ...invalid].filter(
            ({ isRequired, dataType }) => isRequired && dataType !== 'bio',
          )
          // Without all details, a generated bio would have to make things up.
          if (needed.length > 0 && !isOwnText) {
            const labels = needed.map(({ label }) => label).join(', ')
            return {
              error: `Not possible yet. Ask for these first: ${labels}. But if the user has already told you one of them, save it with update_profile instead, in their own words.`,
            }
          }
          const { bio } = await suggestBio(userId, text)
          outcome.bioToShow = bio.suggestion
          return { suggestion: bio.suggestion, isApproved: false }
        }),
    }),

    approve_bio: tool({
      description:
        'Save the suggested bio, only when the user has just agreed to it.',
      inputSchema: z.object({}),
      execute: () =>
        runTool('approve_bio', async () => {
          const { bio, isComplete } = await getStatus()
          // The user can also approve or write it without Priya.
          if (bio.suggestion === null && bio.text !== null) {
            return { bio, isComplete }
          }
          const hasSeenIt =
            bio.suggestion !== null &&
            outcome.bioToShow === null &&
            containsWords(lastReply, bio.suggestion)
          if (bio.suggestion !== null && !hasSeenIt) {
            outcome.bioToShow = bio.suggestion
            return {
              error:
                'Not saved: the user has to see this bio and answer first. Show it now and ask.',
              suggestion: bio.suggestion,
            }
          }
          const status = await approveBio(userId)
          return {
            bio: status.bio,
            isComplete: status.isComplete,
            ...(status.isComplete && {
              next: 'Tell the user that the profile is complete. You may add in one short statement that optional details can be added any time. Ask no question.',
            }),
          }
        }),
    }),
  }

  const createPickerCheck = async () => {
    if (outcome.picker || outcome.bioToShow !== null || outcome.isPaused) {
      return null
    }
    const { missing, invalid } = await getStatus()
    const describeMissing = (toolName: InputTool | null) =>
      JSON.stringify(
        [...missing, ...invalid]
          .filter(
            ({ inputMethod }) =>
              (isPickerMethod(inputMethod)
                ? INPUT_TOOLS[inputMethod]
                : null) === toolName,
          )
          .map(({ field, label, description }) => ({
            field,
            label,
            description,
          })),
      )
    const canAsk = [...missing, ...invalid].some(({ inputMethod }) =>
      isPickerMethod(inputMethod),
    )
    if (!canAsk) return null

    return {
      show_picker: tool({
        description: `The message asks the user for one of these details, or offers to open its picker: ${describeMissing('show_picker')}`,
        inputSchema: tools.show_picker.inputSchema,
        execute: tools.show_picker.execute,
      }),
      show_options: tool({
        description: `The message asks the user for one of these details: ${describeMissing('show_options')}`,
        inputSchema: tools.show_options.inputSchema,
        execute: tools.show_options.execute,
      }),
      no_picker: tool({
        // Without them, the model takes the detail that sounds most similar.
        description: `The message asks for one of these details, which the user types: ${describeMissing(null)}. Also right when it asks for something else or for nothing, or only chats about another topic, even with a question about it. If no detail of the other tools fits exactly, use this.`,
        inputSchema: z.object({}),
        execute: () => ({}),
      }),
    }
  }

  const findStopMessage = (reply: string) => {
    if (
      birthRequirement?.dataType !== 'date_of_birth' ||
      !containsWords(reply, STOP_MARKER)
    ) {
      return null
    }
    const { minAge } = birthRequirement.validation
    const year = latestMessage
      .match(/\b\d{4}\b/g)
      ?.find((number) => isTooYoung(`${number}-01-01`, minAge))
    return createStopMessage(minAge, year && `The year ${year}`)
  }

  const findUnshownBio = async (reply: string) => {
    const isAskingAboutBio = reply.includes('?') && containsWords(reply, 'bio')
    if (!isAskingAboutBio || outcome.picker || outcome.isPaused) return null
    const { suggestion: waiting } = (await getStatus()).bio
    return waiting !== null && !containsWords(reply, waiting) ? waiting : null
  }

  const findBioReview = async (reply: string) => {
    const { bio } = await getStatus()
    const requirement = requirements.find(({ dataType }) => dataType === 'bio')
    if (
      outcome.picker ||
      requirement?.dataType !== 'bio' ||
      bio.suggestion === null ||
      !containsWords(reply, bio.suggestion)
    ) {
      return null
    }
    return {
      text: bio.suggestion,
      maxLength: requirement.validation.maxLength,
    }
  }

  // Settled before Priya writes, because she tends to believe such a message.
  const photos = requirements.find(({ dataType }) => dataType === 'photos')
  const hasPhotos = [...initialStatus.completed, ...initialStatus.invalid].some(
    ({ field, value }) =>
      field === photos?.field && Array.isArray(value) && value.length > 0,
  )
  const photoClaim = readPhotoClaim(latestMessage, lastReply)
  const isFalseClaim = photoClaim === 'has_added' && !hasPhotos
  if (photos && (isFalseClaim || photoClaim === 'wants_to_add')) {
    await showInput('show_picker', photos.field)
    // The same message may contain answers.
    outcome.canStillSave = outcome.picker !== null
  }
  const isPhotoPickerOpen =
    photos !== undefined && outcome.picker?.field === photos.field
  const photoNote = [
    ...(isFalseClaim
      ? [
          'No photo is saved, whatever the user or earlier messages say. Never write that you got one. Say kindly that it has not arrived.',
        ]
      : []),
    ...(isPhotoPickerOpen
      ? [
          'The photo picker is open below your message. Save other answers from the latest message first, if there are any, then ask only to add a photo there.',
        ]
      : []),
  ].join(' ')

  return {
    tools,
    outcome,
    createPickerCheck,
    findStopMessage,
    findUnshownBio,
    findBioReview,
    hasStarted:
      initialStatus.completed.length > 0 || initialStatus.bio.suggestion !== null,
    isComplete: initialStatus.isComplete,
    profileSummary: JSON.stringify({
      ...(photoNote && { photoNote }),
      ...(staysWithMeetly
        ? // Priya asks for whatever she sees is missing.
          { completed: describeStatus(initialStatus).completed }
        : describeWithNext(initialStatus)),
      ...(isPhotoPickerOpen && { askNext: photos.field }),
    }),
  }
}
