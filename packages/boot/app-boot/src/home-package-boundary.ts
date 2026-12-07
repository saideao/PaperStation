/** Keep Node's package-scope lookup inside the Harness home. */

import { lstat, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { DSH_HOME_ENV } from '@deepseek-ai/dsh-home-paths'

const manifest = JSON.stringify({
  private: true,
  description: 'Stops Node.js package scope lookup at the Harness home. Do not delete this file.',
}, undefined, 2) + '\n'

async function manifestStatus(filename: string): Promise<'missing' | 'valid' | 'invalid'> {
  try {
    const entry = await lstat(filename)
    if (!entry.isFile() && !entry.isSymbolicLink()) return 'invalid'
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'invalid'
  }
  try {
    // Expose the BOM to JSON.parse so it rejects it, just like Node's package reader.
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readFile(filename))
    const value: unknown = JSON.parse(text)
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      && !('name' in value || 'exports' in value || 'imports' in value) ? 'valid' : 'invalid'
  } catch (_error) {
    return 'invalid'
  }
}

/**
 * Ensure the package manifest used by the profile resolver exists before it installs its Node hooks.
 * An invalid manifest in a caller-managed home is left intact. Filesystem failures warn and let boot continue.
 * @param profilesDir - profiles directory whose parent supplies the resolver's home package manifest.
 * @param managedHome - whether boot owns the home and can replace an invalid manifest. Defaults to true
 * when `DSH_HOME` is unset or blank.
 */
export async function ensureHomePackageBoundary(
  profilesDir: string,
  managedHome = !process.env[DSH_HOME_ENV]?.trim(),
): Promise<void> {
  const filename = join(dirname(profilesDir), 'package.json')
  const status = await manifestStatus(filename)
  if (status === 'valid') return
  if (status === 'invalid' && !managedHome) {
    console.warn(`dsh: invalid package manifest at ${filename}. Check that it is a BOM-free JSON object without name, exports, or imports so profile packages can load.`)
    return
  }
  try {
    await writeFileAtomic(filename, manifest, { mode: 0o600, dirMode: 0o700 })
  } catch (error) {
    console.warn(`dsh: could not write ${filename}. Profile packages may fail to load.`, error)
  }
}
