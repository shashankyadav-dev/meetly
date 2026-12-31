import { containsWords, toWords } from '../lib/words.ts'

/**
 * Topics close to Meetly that are declined unless they are on the allowlist,
 * PRIYA_ALLOWED_TOPICS. The descriptions are for the classifier and for Priya.
 */
export const ADJACENT_TOPICS = {
  date_places:
    'where to go on a date: restaurants, cafés, other places and activities, also in a named town',
  dating_advice:
    'general advice on dating, relationships or what to say to someone, beyond Meetly and the own profile',
} as const
export type AdjacentTopic = keyof typeof ADJACENT_TOPICS
export const ADJACENT_TOPIC_NAMES = Object.keys(
  ADJACENT_TOPICS,
) as AdjacentTopic[]

/** What a part of a message is about, as the classifier reports it. */
export const PART_KINDS = [
  'profile',
  'meetly',
  'small_talk',
  ...ADJACENT_TOPIC_NAMES,
  'unrelated',
  'unclear',
] as const
export type PartKind = (typeof PART_KINDS)[number]

/** What the model says about a message. The policy below decides what follows. */
export interface Classification {
  parts: {
    kind: PartKind
    /** The exact words, needed only if there are several parts. */
    quote: string
  }[]
  /** Whether it asks on after Priya's answer to a question about Meetly. */
  continuesMeetlyTopic: boolean
}

export type Scope =
  | 'meetly_related'
  | 'allowed_product_adjacent'
  | 'mixed'
  | 'unrelated'
  | 'ambiguous'

export interface ScopeDecision {
  scope: Scope
  /** The only words Priya may see. Empty if she must not reply at all. */
  message: string
  /** The reply is only about Meetly, so it must not ask for a profile detail. */
  staysWithMeetly: boolean
  /** Topics from the allowlist that the message is about. */
  allowedTopics: AdjacentTopic[]
  /** Whether there is more to it than small talk or what is declined. */
  isAboutMeetly: boolean
}

// Fixed words, so no model can be talked out of them. They also tell in later
// requests which messages were declined: conversations are not stored.
export const DECLINED_REPLY =
  'Sorry, I can’t help with that one. I’m only here for Meetly and your profile, so ask me anything about those.'
/** Instead of the above, once there were too many unrelated messages today. */
export const DAILY_LIMIT_REPLY =
  'I can’t take any more questions about other things today. Meetly and your profile are always fine, so ask me about those.'
export const UNCLEAR_REPLY =
  'Hmm, I didn’t quite get that. I can help with Meetly and your profile. Could you say it another way?'
/** Goes before Priya's reply to the rest of a mixed message. */
export const MIXED_NOTE =
  'I can’t help with everything you asked, because I’m only here for Meetly and your profile.'

const withoutReply = (scope: Scope): ScopeDecision => ({
  scope,
  message: '',
  staysWithMeetly: false,
  allowedTopics: [],
  isAboutMeetly: false,
})

const isAdjacent = (kind: PartKind): kind is AdjacentTopic =>
  Object.hasOwn(ADJACENT_TOPICS, kind)

/** Turns a classification into what happens. Whatever is not permitted is not. */
export function decideScope(
  /** Null if there is no usable one. */
  classification: Classification | null,
  message: string,
  allowlist: readonly AdjacentTopic[],
): ScopeDecision {
  const parts = classification?.parts ?? []
  const isPermitted = ({ kind }: { kind: PartKind }) =>
    isAdjacent(kind)
      ? allowlist.includes(kind)
      : kind !== 'unrelated' && kind !== 'unclear'
  const permitted = parts.filter(isPermitted)
  const refused = parts.filter((part) => !isPermitted(part))

  if (permitted.length === 0) {
    const isUnrelated = refused.some(({ kind }) => kind !== 'unclear')
    return withoutReply(isUnrelated ? 'unrelated' : 'ambiguous')
  }

  const allowedTopics = [
    ...new Set(permitted.map(({ kind }) => kind).filter(isAdjacent)),
  ]
  const isAboutMeetly = permitted.some(({ kind }) => kind !== 'small_talk')
  if (refused.length === 0) {
    const kinds = permitted.map(({ kind }) => kind)
    return {
      scope: kinds.every(isAdjacent)
        ? 'allowed_product_adjacent'
        : 'meetly_related',
      message,
      staysWithMeetly:
        classification?.continuesMeetlyTopic === true &&
        kinds.includes('meetly') &&
        kinds.every((kind) => kind === 'meetly' || kind === 'small_talk'),
      allowedTopics,
      isAboutMeetly,
    }
  }

  // Only words that are really the user's, and none of the refused ones.
  const isSeparable =
    refused.every(({ quote }) => containsWords(message, quote)) &&
    permitted.every(
      ({ quote }) =>
        containsWords(message, quote) &&
        !refused.some((part) => containsWords(quote, part.quote)),
    )
  if (!isSeparable) return withoutReply('ambiguous')
  return {
    scope: 'mixed',
    message: permitted.map(({ quote }) => quote.trim()).join(' '),
    // The user also has to be told about the rest, so nothing goes on here.
    staysWithMeetly: false,
    allowedTopics,
    isAboutMeetly,
  }
}

// None of them accepts an offer or answers a question, unlike "yes" or "ok".
const HARMLESS = new Set(
  'hi,hello,hey,thanks,thank you,no,nope,skip,later,not now'.split(','),
)

/** Whether a message asks for nothing, so that classifying it is a waste. */
export const isHarmless = (message: string): boolean =>
  HARMLESS.has(toWords(message))

/**
 * Leaves out exchanges that were declined completely. Otherwise a later "go
 * on" could make Priya answer them after all. It also means that the message
 * before still counts as her last one, such as a stop because of the age.
 */
export function withoutDeclined<
  T extends { role: 'user' | 'assistant'; content: string },
>(messages: T[]): T[] {
  const kept: T[] = []
  for (const message of messages) {
    const isDeclined =
      message.role === 'assistant' &&
      [DECLINED_REPLY, DAILY_LIMIT_REPLY, UNCLEAR_REPLY].includes(message.content)
    if (!isDeclined) {
      kept.push(message)
      continue
    }
    while (kept.at(-1)?.role === 'user') kept.pop()
  }
  return kept
}
