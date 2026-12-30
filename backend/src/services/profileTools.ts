import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { HttpError } from '../lib/HttpError.ts'
import type { FindPlaces } from '../lib/places.ts'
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
  /** The picker came with an unrelated question, which may contain answers. */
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

const toWords = (text: string) =>
  text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ') ?? ''

/** Whether a text contains the words, ignoring punctuation and line breaks. */
export function containsWords(text: string, words: string): boolean {
  const wanted = toWords(words)
  return wanted !== '' && ` ${toWords(text)} `.includes(` ${wanted} `)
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
}

/**
 * Tools for one reply to one user. The user ID comes from the verified token
 * and is no tool input, so the model can neither see nor choose it.
 */
export async function createProfileTools(
  { userId, lastReply, latestMessage, userMessages }: ToolContext,
  /** Without it, every typed place has to be confirmed in the picker. */
  findPlaces: FindPlaces = async () => [],
): Promise<ProfileToolset> {
  const [requirements, initialStatus] = await Promise.all([
    getActiveRequirements(),
    getProfileStatus(userId),
  ])
  const findRequirement = (field: string) =>
    requirements.find((requirement) => requirement.field === field)

  const { suggestion } = initialStatus.bio
  // Someone who comes back in the middle of the review has to see the bio again.
  const isReturning = lastReply === '' && latestMessage === ''
  const outcome: ToolOutcome = {
    picker: null,
    bioToShow: isReturning ? suggestion : null,
    isPaused: false,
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

  let mentionedPlace = ''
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
      const { label, inputMethod } = requirement
      let { validation } = requirement
      if (requirement.dataType === 'photos') {
        // New photos are added to those already in the profile.
        const { completed, invalid } = await getProfileStatus(userId)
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
        next: 'Write your message now. If the user asked something, answer that completely first. End by asking for this one detail. It is not saved yet.',
      }
    })

  /**
   * Leads from the answer to an unrelated question back to the profile. Only
   * required details are worth that: optional ones would never stop.
   */
  const returnToProfile = async (nextField: string) => {
    const { missing, invalid } = await getProfileStatus(userId)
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
      description: `${description} It saves the answer itself. For the fields: ${fields.join(', ')}`,
      inputSchema: z.object({ field: z.string(), place: placeSchema }),
      execute: ({ field, place }) => {
        setPlace(place)
        return showInput(toolName, field)
      },
    })
  }

  const tools = {
    pause_onboarding: tool({
      description:
        'Call this first whenever the latest message is about something other than the profile, also about Meetly. The reason decides whether this one reply stays with that topic or returns to the profile at its end. Do not call it when the user is done with the topic or wants to continue, or for a question about a detail you need. It changes nothing in the profile.',
      inputSchema: z.object({
        reason: z
          .enum([
            'asks_for_more',
            'accepts_offer',
            'need_to_ask_back',
            'new_question',
          ])
          .describe(
            'new_question: a topic your previous message was not about, also how-to questions with a long answer. asks_for_more: the user asks in their own words for more of what your previous message was about. accepts_offer: the user only agrees to something you offered or suggested, for example with "yes". need_to_ask_back: you cannot answer yet, because the user left out something you need, such as the code they want help with.',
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
          if (!isFollowUp && reason !== 'need_to_ask_back') {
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
          describeStatus(await getProfileStatus(userId)),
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
      }),
      execute: ({ answers }) =>
        runTool('update_profile', async () => {
          const { completed } = await getProfileStatus(userId)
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
                containsWords(latestMessage, quote)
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
            } else {
              updates[field] = matchListType(requirement, value)
            }
          }

          const { saved, rejected, status } = await updateProfile(
            userId,
            updates,
          )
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
          // Otherwise Priya asks on, even for what she has just saved.
          const afterSaving = status.isComplete
            ? 'Nothing required is missing: ask for another detail only if the user has asked to add more, and never for one listed as completed.'
            : 'Then ask for the next missing detail, not for the location, and make the call named in its askWith before.'
          return {
            ...(status.isComplete &&
              saved.length > 0 && {
                next: `Say in a few words which detail you saved, by its name: ${saved.map((field) => findRequirement(field)?.label ?? field).join(', ')}. It may be another one than you asked for. ${afterSaving}`,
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
            profile: describeStatus(status),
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
      inputSchema: z.object({ text: z.string() }),
      execute: ({ text }) =>
        runTool('suggest_bio', async () => {
          const isOwnText = containsWords(latestMessage, text)
          if (outcome.isPaused && !isOwnText) return { error: PAUSED }
          const { missing, invalid } = await getProfileStatus(userId)
          const needed = [...missing, ...invalid].filter(
            ({ isRequired, dataType }) => isRequired && dataType !== 'bio',
          )
          // Without all details, a generated bio would have to make things up.
          if (needed.length > 0 && !isOwnText) {
            const labels = needed.map(({ label }) => label).join(', ')
            return { error: `Not possible yet. Ask for these first: ${labels}` }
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
          const { bio, isComplete } = await getProfileStatus(userId)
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
    const { missing, invalid } = await getProfileStatus(userId)
    const describeMissing = (toolName: InputTool) =>
      JSON.stringify(
        [...missing, ...invalid]
          .filter(
            ({ inputMethod }) =>
              isPickerMethod(inputMethod) &&
              INPUT_TOOLS[inputMethod] === toolName,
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
        description:
          'The message asks for something else, or for nothing. Also right when it only chats about another topic, even with a question about it.',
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

  const findBioReview = async (reply: string) => {
    const { bio } = await getProfileStatus(userId)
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

  return {
    tools,
    outcome,
    createPickerCheck,
    findStopMessage,
    findBioReview,
    hasStarted:
      initialStatus.completed.length > 0 || initialStatus.bio.suggestion !== null,
    isComplete: initialStatus.isComplete,
    profileSummary: JSON.stringify(describeStatus(initialStatus)),
  }
}
