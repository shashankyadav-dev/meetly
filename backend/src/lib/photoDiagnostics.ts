/**
 * TEMPORARY: traces photo moderation. Remove this file and its calls once the
 * investigation is done. Never pass image contents, user IDs, photo IDs or
 * credentials.
 */
export function logPhotoStep(
  step: string,
  details: Record<string, string | number | boolean | readonly string[]> = {},
): void {
  console.info(JSON.stringify({ scope: 'photo-moderation', step, ...details }))
}
