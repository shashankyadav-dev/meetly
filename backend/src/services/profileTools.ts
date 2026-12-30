import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { HttpError } from '../lib/HttpError.ts'
import type { ProfileRequirement } from '../schemas/profileRequirement.ts'
import {
  approveBio,
  checkProfileCompletion,
  getProfileStatus,
  suggestBio,
  updateProfile,
  type ProfileStatus,
} from './profile.ts'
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
}

export interface ProfileToolset {
  /** The profile as it is before the reply, for the instructions. */
  profileSummary: string
  tools: ToolSet
  outcome: ToolOutcome
  /**
   * Tools to decide whether a finished message needs a picker after all. Null
   * if one is shown already, or if no detail with a picker is missing.
   */
  createPickerCheck: () => Promise<ToolSet | null>
  /** The bio the user has to decide on, if the reply shows one. */
  findBioReview: (reply: string) => Promise<BioReview | null>
  /** Whether anything has been saved before this reply. */
  hasStarted: boolean
}

const isPickerMethod = (method: string): method is PickerMethod =>
  Object.hasOwn(INPUT_TOOLS, method)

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

const toWords = (text: string) =>
  text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ') ?? ''

/** Whether a text contains the words, ignoring punctuation and line breaks. */
export function containsWords(text: string, words: string): boolean {
  const wanted = toWords(words)
  return wanted !== '' && ` ${toWords(text)} `.includes(` ${wanted} `)
}

export interface ToolContext {
  /** From the verified token. */
  userId: string
  /** Priya's message that the user is answering. */
  lastReply: string
  /** What the user has written since. */
  latestMessage: string
}

/**
 * Tools for one reply to one user. The user ID comes from the verified token
 * and is no tool input, so the model can neither see nor choose it.
 */
export async function createProfileTools({
  userId,
  lastReply,
  latestMessage,
}: ToolContext): Promise<ProfileToolset> {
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
  }
  const writableFields = requirements
    .filter(({ dataType }) => dataType !== 'bio')
    .filter((requirement) => !needsPicker(requirement))
    .map(describeRequirement)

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
      outcome.picker = { field, label, inputMethod, validation }
      return {
        shown: true,
        next: 'Ask the user for this one detail. It is not saved yet.',
      }
    })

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
      inputSchema: z.object({ field: z.string() }),
      execute: ({ field }) => showInput(toolName, field),
    })
  }

  const tools = {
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
      description: `Save or correct the answers in the user's latest message, all together. Leave out answers from earlier messages. Returns what was saved and what was rejected with the reason. Dates as YYYY-MM-DD. Fields: ${JSON.stringify(writableFields)}`,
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
                .describe("The user's exact words that give this answer."),
            }),
          )
          .min(1),
      }),
      execute: ({ answers }) =>
        runTool('update_profile', async () => {
          const { completed } = await getProfileStatus(userId)
          const updates: Record<string, unknown> = {}
          const refused: { field: string; problem: string }[] = []

          for (const { field, value, quote } of answers) {
            const requirement = findRequirement(field)
            const current = completed.find((item) => item.field === field)
            const currentValue = JSON.stringify(
              describeValue(current?.value, current?.dataType),
            )

            if (requirement && needsPicker(requirement)) {
              const problem = current
                ? `Unchanged. Already saved by the picker: ${currentValue}. Only show_picker can change it.`
                : 'Not saved. Call show_picker now, so the user can save it.'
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
          return {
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
          const { missing, invalid } = await getProfileStatus(userId)
          const needed = [...missing, ...invalid].filter(
            ({ isRequired, dataType }) => isRequired && dataType !== 'bio',
          )
          // Without all details, a generated bio would have to make things up.
          if (needed.length > 0 && !containsWords(latestMessage, text)) {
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
          return { bio: status.bio, isComplete: status.isComplete }
        }),
    }),
  }

  const createPickerCheck = async () => {
    if (outcome.picker || outcome.bioToShow !== null) return null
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
        description: 'The message asks for something else, or for nothing.',
        inputSchema: z.object({}),
        execute: () => ({}),
      }),
    }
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
    findBioReview,
    hasStarted:
      initialStatus.completed.length > 0 || initialStatus.bio.suggestion !== null,
    profileSummary: JSON.stringify(describeStatus(initialStatus)),
  }
}
