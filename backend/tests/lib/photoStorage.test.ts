import type { App } from 'firebase-admin/app'
import { beforeEach, expect, it, vi } from 'vitest'
import { createPhotoStorage } from '../../src/lib/photoStorage.ts'

const file = vi.hoisted(() => ({
  save: vi.fn(),
  download: vi.fn(),
  delete: vi.fn(),
  exists: vi.fn(),
}))
const getFile = vi.hoisted(() => vi.fn())
vi.mock('firebase-admin/storage', () => ({
  getStorage: () => ({ bucket: () => ({ file: getFile }) }),
}))

const storage = createPhotoStorage({} as App)
const failure = (code: number) =>
  Object.assign(new Error('secret-bucket detail'), { code })

beforeEach(() => {
  vi.resetAllMocks()
  getFile.mockReturnValue(file)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

it('keeps photos in their own folder', async () => {
  await storage.save('id', Buffer.from('a'))
  expect(getFile).toHaveBeenCalledWith('photos/id')
  expect(file.save).toHaveBeenCalledWith(
    Buffer.from('a'),
    expect.objectContaining({ contentType: 'image/webp' }),
  )
})

it('returns null for a photo that does not exist', async () => {
  file.download.mockRejectedValue(failure(404))
  expect(await storage.load('id')).toBeNull()
})

it('reports failures without details, which go to the log', async () => {
  file.save.mockRejectedValue(failure(404))
  file.download.mockRejectedValue(failure(403))
  file.exists.mockRejectedValue(failure(403))
  file.delete.mockRejectedValue(new Error('secret-bucket detail'))
  const attempts = [
    storage.save('id', Buffer.from('a')),
    storage.load('id'),
    storage.exists('id'),
    storage.remove('id'),
  ]
  for (const attempt of attempts) {
    await expect(attempt).rejects.toMatchObject({
      status: 503,
      message: expect.not.stringContaining('secret'),
    })
  }
  expect(console.error).toHaveBeenCalledTimes(4)
})
