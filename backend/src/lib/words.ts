/** The words of a text in lower case, without punctuation and line breaks. */
export const toWords = (text: string): string =>
  text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ') ?? ''

/** Whether a text contains the words, ignoring punctuation and line breaks. */
export function containsWords(text: string, words: string): boolean {
  const wanted = toWords(words)
  return wanted !== '' && ` ${toWords(text)} `.includes(` ${wanted} `)
}
