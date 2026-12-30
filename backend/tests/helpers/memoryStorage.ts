import type { PhotoStorage } from '../../src/lib/photoStorage.ts'

/** Stands in for Firebase Storage. */
export function createMemoryStorage(): PhotoStorage & {
  files: Map<string, Buffer>
} {
  const files = new Map<string, Buffer>()
  return {
    files,
    save: async (photoId, photo) => {
      files.set(photoId, photo)
    },
    load: async (photoId) => files.get(photoId) ?? null,
    exists: async (photoId) => files.has(photoId),
    remove: async (photoId) => {
      files.delete(photoId)
    },
  }
}
