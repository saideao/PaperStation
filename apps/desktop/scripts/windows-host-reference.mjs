import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const windowsHostFiles = ['index.js', 'cli.js', 'paperpanel/native-agent-supervisor.js']

/** Digest a whole file without buffering the ASAR in memory. */
async function fileSha256(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

/** Record the independently staged Host inputs for this exact ASAR, outside the shipped package. */
export async function recordWindowsHostReference(directory, archive, hostLib) {
  const hashes = Object.fromEntries(await Promise.all(windowsHostFiles.map(async name =>
    [name, await fileSha256(join(hostLib, name))])))
  const destination = join(directory, (await fileSha256(archive)) + '.json')
  await mkdir(directory, { recursive: true })
  const temporary = destination + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temporary, JSON.stringify(hashes) + '\n', { flag: 'wx' })
    await rename(temporary, destination)
  } finally {
    await rm(temporary, { force: true })
  }
}

/** Read the reference produced by the builder for the exact ASAR being checked. */
export async function readWindowsHostReference(directory, archive) {
  const digest = await fileSha256(archive)
  let text
  try {
    text = await readFile(join(directory, digest + '.json'), 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    throw new Error('No Windows Desktop Host build reference for this ASAR. Check from the packaging checkout or provide the matching desktop-host/lib for an older build.', { cause: error })
  }
  const hashes = JSON.parse(text)
  if (hashes === null || typeof hashes !== 'object' || Object.keys(hashes).length !== windowsHostFiles.length ||
    windowsHostFiles.some(name => typeof hashes[name] !== 'string' || !/^[a-f0-9]{64}$/u.test(hashes[name]))) {
    throw new Error('Invalid Windows Desktop Host build reference')
  }
  return hashes
}

/** Resolve the non-shipping reference directory shared by the builder and release checker. */
export function windowsHostReferenceDirectory(repo) {
  return join(repo, 'apps', 'desktop', '.desktop-build', 'release-host-references')
}
