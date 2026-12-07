/** Load only Desktop-selected images and keep a validated snapshot of their original bytes. */
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { basename, isAbsolute } from 'node:path'
import type { NativeImageRejection } from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'

const MAX_IMAGE_BYTES = 4 * 1024 * 1024
const MAX_TOTAL_BYTES = 8 * 1024 * 1024
const MAX_IMAGE_PIXELS = 24_000_000
const mediaTypes = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const

export interface NativeSelectedImage {
  readonly name: string
  readonly mediaType: typeof mediaTypes[keyof typeof mediaTypes]
  readonly data: Uint8Array
}

class RejectedImage extends Error {
  constructor(readonly reason: NativeImageRejection) { super(reason) }
}

async function readFile(path: string): Promise<Buffer> {
  const original = await lstat(path)
  if (!original.isFile() || original.size === 0) throw new RejectedImage('format')
  if (original.size > MAX_IMAGE_BYTES) throw new RejectedImage('size')
  const flags = process.platform === 'win32' ? constants.O_RDONLY : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  const file = await open(path, flags)
  try {
    const current = await file.stat()
    if (!current.isFile() || current.dev !== original.dev || current.ino !== original.ino || current.size !== original.size) {
      throw new RejectedImage('format')
    }
    const data = Buffer.alloc(current.size + 1)
    let size = 0
    while (size < data.length) {
      const { bytesRead } = await file.read(data, size, data.length - size, size)
      if (bytesRead === 0) break
      size += bytesRead
    }
    const after = await file.stat()
    if (size !== current.size || after.mtimeMs !== original.mtimeMs || after.ctimeMs !== original.ctimeMs) {
      throw new RejectedImage('format')
    }
    return data.subarray(0, size)
  } finally { await file.close() }
}

async function decode(path: string): Promise<NativeSelectedImage> {
  if (!isAbsolute(path)) throw new RejectedImage('format')
  const data = await readFile(path)
  const { default: sharp } = await import('sharp')
  const image = sharp(data, { limitInputPixels: false, failOn: 'warning' })
  const { format, pages, width, height } = await image.metadata()
  if (format !== 'png' && format !== 'jpeg' && format !== 'webp') throw new RejectedImage('format')
  if ((pages ?? 1) !== 1 || (format === 'png' && animatedPng(data))) throw new RejectedImage('format')
  if (width * height > MAX_IMAGE_PIXELS) throw new RejectedImage('pixels')
  await image.resize(1, 1).png().toBuffer()
  return { name: basename(path).slice(0, 256), mediaType: mediaTypes[format], data }
}

function animatedPng(data: Buffer): boolean {
  // APNG's animation-control chunk appears before the first image-data chunk.
  for (let offset = 8; offset + 12 <= data.length; offset += 12 + data.readUInt32BE(offset)) {
    const type = data.toString('ascii', offset + 4, offset + 8)
    if (type === 'acTL') return true
    if (type === 'IDAT' || type === 'IEND') return false
  }
  return false
}

/**
 * Check each picked file independently using the same decoder as turn admission.
 * @param paths Absolute native paths handed over by the Desktop picker.
 * @returns Null for accepted files, otherwise a stable rejection reason in input order.
 */
export async function checkNativeImages(paths: readonly string[]): Promise<(NativeImageRejection | null)[]> {
  const results: (NativeImageRejection | null)[] = []
  for (const path of paths) {
    try { await decode(path); results.push(null) }
    catch (error) { results.push(error instanceof RejectedImage ? error.reason : 'format') }
  }
  return results
}

/**
 * Read the selected files once. Reject changed, missing, oversized or unsupported files as one batch.
 * @param paths Absolute native file paths provided by Desktop.
 * @returns The validated original image bytes in selection order.
 */
export async function loadNativeImages(paths: readonly string[]): Promise<NativeSelectedImage[]> {
  const images: NativeSelectedImage[] = []
  let remaining = MAX_TOTAL_BYTES
  for (const path of paths) {
    try {
      const image = await decode(path)
      if (image.data.byteLength > remaining) throw new NativeAgentFailure('ATTACHMENT_UNSUPPORTED')
      images.push(image)
      remaining -= image.data.byteLength
    } catch (_error) {
      // The provider receives bytes only after the complete selection passes validation.
      throw new NativeAgentFailure('ATTACHMENT_UNSUPPORTED')
    }
  }
  return images
}
