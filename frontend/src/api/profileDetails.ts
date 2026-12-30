import { apiRequest } from './index'
import { isRecord, parseChoices } from './parse'

/** An answer from the onboarding. Choices are given by their labels. */
export type ProfileDetail = { field: string; label: string } & (
  | { type: 'text'; text: string }
  | { type: 'list'; items: string[] }
  /** YYYY-MM-DD. */
  | { type: 'dateOfBirth'; date: string }
  /** Main photo first. */
  | { type: 'photos'; photoIds: string[] }
)

export interface OpenDetail {
  field: string
  label: string
  /** An answer exists, but it no longer fits the question. */
  isOutdated: boolean
}

export interface ProfileDetails {
  answered: ProfileDetail[]
  open: OpenDetail[]
}

const fail = (): never => {
  throw new Error('Unexpected profile details')
}

const toText = (value: unknown): string =>
  typeof value === 'string' ? value : fail()

const toArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : fail()

const toRecord = (value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : fail()

function parseNames(data: unknown): { field: string; label: string } {
  const { field, label } = toRecord(data)
  return { field: toText(field), label: toText(label) }
}

function parseDetail(data: unknown): ProfileDetail {
  const { dataType, validation, value } = toRecord(data)
  const names = parseNames(data)

  // Profiles store values. The user's own words have no label.
  const findLabel = (answer: unknown) => {
    const text = toText(answer)
    const choices = parseChoices(toRecord(validation).choices)
    return choices.find((choice) => choice.value === text)?.label ?? text
  }

  switch (dataType) {
    case 'text':
    case 'bio':
      return { ...names, type: 'text', text: toText(value) }
    case 'choice':
      return { ...names, type: 'text', text: findLabel(value) }
    case 'choices':
      return { ...names, type: 'list', items: toArray(value).map(findLabel) }
    case 'date_of_birth': {
      const date = toText(value)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail()
      return { ...names, type: 'dateOfBirth', date }
    }
    case 'location': {
      const { name, region } = toRecord(value)
      // Some places have no region.
      const parts = [toText(name), toText(region)].filter(Boolean)
      return { ...names, type: 'text', text: parts.join(', ') }
    }
    case 'photos':
      return { ...names, type: 'photos', photoIds: toArray(value).map(toText) }
    default:
      return fail()
  }
}

function parseDetails(data: unknown): ProfileDetails {
  const { completed, missing, invalid } = toRecord(data)
  return {
    answered: toArray(completed).map(parseDetail),
    open: [
      ...toArray(invalid).map((item) => ({
        ...parseNames(item),
        isOutdated: true,
      })),
      ...toArray(missing).map((item) => ({
        ...parseNames(item),
        isOutdated: false,
      })),
    ],
  }
}

/** Everything the signed-in user has told Priya, in the backend's order. */
export const fetchProfileDetails = (
  signal: AbortSignal,
): Promise<ProfileDetails> =>
  apiRequest('/profile', { signal, parse: parseDetails })
