import sharp from 'sharp'
import { HttpError } from './HttpError.ts'

const ACCEPTED_FORMATS = ['jpeg', 'png', 'webp']
const MAX_SIDE_PX = 2048
// Small files can unpack to enormous images. Phones take up to 50 megapixels.
const MAX_PIXELS = 60_000_000

/**
 * Turns an upload into the WebP file to store. Encoding it again proves that it
 * is an image, and drops its metadata, such as where the photo was taken.
 */
export async function preparePhoto(upload: Buffer): Promise<Buffer> {
  try {
    const image = sharp(upload, { limitInputPixels: MAX_PIXELS })
    const { format } = await image.metadata()
    if (!ACCEPTED_FORMATS.includes(format)) {
      throw new Error(`Unsupported format ${format}`)
    }
    return await image
      .autoOrient()
      .resize({
        width: MAX_SIDE_PX,
        height: MAX_SIDE_PX,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer()
  } catch (error) {
    console.warn(
      `Refused a photo: ${error instanceof Error ? error.message : 'unknown error'}`,
    )
    throw new HttpError(
      400,
      'invalid_photo',
      'This file can’t be used. Choose a JPG, PNG or WebP photo.',
    )
  }
}
