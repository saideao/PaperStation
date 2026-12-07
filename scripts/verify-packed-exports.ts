/** Pack the built workspace members with exports and validate the resulting archives. */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execa } from 'execa'
import { readWorkspaceManifests } from './check-workspace-constraints.ts'
import { pnpmInvocation } from './pnpm-invocation.ts'
import { tarballName } from './release/families.ts'
import { missingPackedExports } from './release/packed-exports.ts'
import { isEntry } from './release/process.ts'
import { packedManifest, tarballFiles } from './release/tarball.ts'

/**
 * Pack workspace members with export tables into a temporary directory and check every resulting archive.
 * @param root - built repository or built workspace fixture.
 * @returns Archive count and export targets absent from their archives.
 * @throws If the workspace inventory or a pack fails.
 */
export async function verifyPackedWorkspaceExports(root: string): Promise<{
  readonly packageCount: number
  readonly problems: readonly string[]
}> {
  const members = readWorkspaceManifests(root).filter(({ manifest }) => manifest.exports != null
    || manifest.publishConfig !== undefined && 'exports' in manifest.publishConfig)
    .map(({ dir, manifest }) => {
      const { name, version } = manifest
      if (!name || !version) throw new Error(`${dir}/package.json must declare name and version for packing.`)
      return { dir, name, version }
    })
  if (members.length === 0) throw new Error('No workspace packages declare exports.')

  const destination = await mkdtemp(join(tmpdir(), 'dsh-packed-exports-'))
  try {
    const invocation = pnpmInvocation([
      'pack', '--recursive', '--config.ignore-scripts=true', '--workspace-concurrency=2', '--pack-destination', destination,
      ...members.map(({ name }) => '--filter=' + name),
    ])
    // The build supplies exports. Pack hooks may stage unrelated payload such as CLI documentation.
    await execa(invocation.command, invocation.args, { cwd: root, stdout: 'ignore', killDescendants: true })
    const problems: string[] = []
    for (const member of members) {
      const tarball = join(destination, tarballName(member))
      const { name, version, exports } = packedManifest(tarball)
      if (name !== member.name || version !== member.version) throw new Error(`${tarball} does not contain the manifest for ${member.name}@${member.version}.`)
      problems.push(...missingPackedExports(exports, tarballFiles(tarball)).map(problem => `${member.dir}/package.json: ${problem}`))
    }
    return { packageCount: members.length, problems }
  } finally {
    await rm(destination, { recursive: true, force: true })
  }
}

if (isEntry(import.meta.url)) {
  const { packageCount, problems } = await verifyPackedWorkspaceExports(resolve(import.meta.dirname, '..'))
  if (problems.length > 0) {
    console.error(problems.join('\n'))
    process.exitCode = 1
  } else {
    console.log(`verify-packed-exports: ${String(packageCount)} workspace archives passed.`)
  }
}
