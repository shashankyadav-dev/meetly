import type { Choice } from './chat'

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export function parseChoices(data: unknown): Choice[] {
  if (!Array.isArray(data)) throw new Error('Unexpected choices')
  return data.map((choice: unknown) => {
    if (
      !isRecord(choice) ||
      typeof choice.value !== 'string' ||
      typeof choice.label !== 'string'
    ) {
      throw new Error('Unexpected choices')
    }
    const { value, label, isExclusive } = choice
    return { value, label, isExclusive: isExclusive === true }
  })
}
