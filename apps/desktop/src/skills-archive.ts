/** Extract selected skill archives into a private preview directory. */
import { on } from 'node:events'
import { constants, createWriteStream } from 'node:fs'
import { lstat, mkdir, open } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { Transform, type Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { crc32 } from 'node:zlib'
import { fromBuffer, type Entry, type ZipFile } from 'yauzl'
import { SkillImportError, validSkillFolderName } from './skills-installation.ts'

const MAX_BYTES = 128 * 1024 * 1024
const MAX_ENTRIES = 4096

async function archiveBytes(source: string): Promise<Buffer> {
  const info = await lstat(source)
  if (info.isSymbolicLink()) throw new SkillImportError('symbolic-link', basename(source))
  if (!info.isFile() || info.size > MAX_BYTES) throw new SkillImportError('archive-invalid')
  const handle = await open(source, constants.O_RDONLY | ((constants as { O_NOFOLLOW?: number }).O_NOFOLLOW ?? 0))
  try {
    const opened = await handle.stat()
    if (!opened.isFile() || opened.dev !== info.dev || opened.ino !== info.ino || opened.size !== info.size) {
      throw new SkillImportError('changed', basename(source))
    }
    const data = Buffer.alloc(info.size)
    for (let offset = 0; offset < data.length;) {
      const { bytesRead } = await handle.read(data, offset, data.length - offset, offset)
      if (bytesRead === 0) throw new SkillImportError('archive-invalid')
      offset += bytesRead
    }
    const finished = await handle.stat()
    if (finished.size !== opened.size || finished.mtimeMs !== opened.mtimeMs) throw new SkillImportError('changed', basename(source))
    return data
  } finally { await handle.close() }
}

function openArchive(bytes: Buffer): Promise<ZipFile> {
  return new Promise((resolve, reject) => {
    fromBuffer(bytes, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true }, (error, archive) => {
      if (error) reject(error)
      else resolve(archive)
    })
  })
}

function readEntry(archive: ZipFile, entry: Entry): Promise<Readable> {
  return new Promise((resolve, reject) => {
    archive.openReadStream(entry, (error, source) => {
      if (error) reject(error)
      else resolve(source)
    })
  })
}

function checkCrc(entry: Entry): Transform {
  let checksum = 0
  return new Transform({
    transform(data: Buffer, _encoding, done) {
      checksum = crc32(data, checksum)
      done(null, data)
    },
    flush(done) {
      done(checksum === (entry.crc32 >>> 0) ? undefined : new SkillImportError('archive-invalid'))
    },
  })
}

/**
 * Expand a ZIP into the exclusively owned preview staging directory.
 * @param source Absolute path selected by a picker or drop.
 * @param stage Private directory reserved for this archive.
 * @returns The root folder to pass to normal Skill inspection.
 */
export async function unpackSkillArchive(source: string, stage: string): Promise<string> {
  const folder = basename(source, extname(source))
  if (!validSkillFolderName(folder)) throw new SkillImportError('invalid-folder-name', folder)
  const root = join(stage, folder)
  const archive = await openArchive(await archiveBytes(source)).catch(() => { throw new SkillImportError('archive-invalid') })
  try {
    if (archive.entryCount > MAX_ENTRIES) throw new SkillImportError('archive-invalid')
    await mkdir(root, { mode: 0o700 })
    const seen = new Set<string>()
    let bytes = 0
    const entries = on(archive, 'entry', { close: ['end'] }) as AsyncIterableIterator<[Entry]>
    archive.readEntry()
    for await (const [entry] of entries) {
      const mode = entry.externalFileAttributes >>> 16
      const kind = mode & 0o170000
      const directory = entry.fileName.endsWith('/') || kind === 0o040000
        || (entry.versionMadeBy >>> 8) === 0 && (entry.externalFileAttributes & 0x10) !== 0
      const names = entry.fileName.replace(/\/$/u, '').split('/')
      if (names.some(name => !validSkillFolderName(name))) throw new SkillImportError('archive-unsafe')
      if (kind === 0o120000) throw new SkillImportError('symbolic-link', entry.fileName)
      if (kind !== 0 && kind !== 0o040000 && kind !== 0o100000) throw new SkillImportError('archive-unsafe')
      const address = names.join('/').normalize('NFC').toLowerCase()
      if (seen.has(address)) throw new SkillImportError('archive-unsafe')
      seen.add(address)
      bytes += entry.uncompressedSize
      if (bytes > MAX_BYTES) throw new SkillImportError('archive-invalid')
      if (names[0] !== '__MACOSX') {
        const path = join(root, ...names)
        if (directory) await mkdir(path, { recursive: true, mode: 0o700 })
        else {
          await mkdir(dirname(path), { recursive: true, mode: 0o700 })
          await pipeline(await readEntry(archive, entry), checkCrc(entry), createWriteStream(path, {
            flags: 'wx', mode: 0o600 | (mode & 0o111),
          }))
        }
      }
      archive.readEntry()
    }
    return root
  } catch (error) {
    if (error instanceof SkillImportError) throw error
    if (error instanceof Error && /absolute path|invalid relative path|invalid characters in fileName/iu.test(error.message)) {
      throw new SkillImportError('archive-unsafe')
    }
    throw new SkillImportError('archive-invalid')
  } finally { archive.close() }
}
