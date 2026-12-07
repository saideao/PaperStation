/** Bind runtime lock resolutions to the current workspace archives before a frozen install. */

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import yaml from 'js-yaml'
import { lt, valid } from 'semver'
import { recordPackagingEvent } from './packaging-run.mjs'
import { packedManifest } from '../../../scripts/release/tarball.ts'
import { DESKTOP_PACKAGES_DIR, verifyDesktopCoreLockfile, type DesktopCorePackageSet } from '../src/core-package-set.ts'

const DEPENDENCY_FIELDS = [
  'name', 'version', 'dependencies', 'optionalDependencies', 'peerDependencies', 'peerDependenciesMeta',
  'bundleDependencies', 'bundledDependencies', 'engines', 'os', 'cpu', 'libc',
] as const

function sortManifest(value: unknown): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value
  return Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, entry]) => [key, sortManifest(entry)]))
}

/**
 * Fingerprint dependency declarations in each verified workspace archive.
 * @param projectRoot - Staging project containing the verified package set.
 * @param packageSet - Records for the workspace tarballs supplying Desktop.
 * @returns Declaration digests by package identity, independent of archive bytes.
 */
export function packedDependencyDigests(projectRoot: string, packageSet: DesktopCorePackageSet): Record<string, string> {
  return Object.fromEntries(packageSet.packages.map(({ name, version, file }) => {
    const manifest = packedManifest(join(projectRoot, DESKTOP_PACKAGES_DIR, file))
    const identity = `${name}@${version}`
    if (manifest.name !== name || manifest.version !== version) {
      throw new Error(`desktop runtime: archived identity does not match ${identity}`)
    }
    const declarations = Object.fromEntries(DEPENDENCY_FIELDS.map(field => [field, sortManifest(manifest[field])]))
    return [identity, createHash('sha256').update(JSON.stringify(declarations)).digest('hex')]
  }))
}

/**
 * Stage the pinned dependency graph with the verified archive integrities for this build.
 * @param sourceDirectory - Target-specific pinned lock and declaration digests.
 * @param projectRoot - Staging project with verified workspace archives.
 * @param packageSet - Exact set of local packages supplying Desktop.
 */
export function stagePinnedRuntimeLock(sourceDirectory: string, projectRoot: string, packageSet: DesktopCorePackageSet): void {
  const lockfile = yaml.load(readFileSync(join(sourceDirectory, 'pnpm-lock.yaml'), 'utf8')) as RuntimeLock
  const pinned = JSON.parse(readFileSync(join(sourceDirectory, 'local-dependencies.json'), 'utf8')) as Record<string, string>
  const actual = packedDependencyDigests(projectRoot, packageSet)
  for (const identity of new Set([...Object.keys(pinned), ...Object.keys(actual)])) {
    if (actual[identity] !== pinned[identity]) {
      throw new Error(`desktop runtime: dependency declarations differ for ${identity}; update the pinned runtime lock explicitly`)
    }
  }

  prepareRuntimeResolutions(lockfile, packageSet, 'pinned')
  writeFileSync(join(projectRoot, 'pnpm-lock.yaml'), yaml.dump(lockfile, { noRefs: true, lineWidth: -1 }), { mode: 0o600 })
}

/**
 * Reject a generated lock whose workspace archive paths or digests differ from this build.
 * @param contents - Generated pnpm lockfile before its frozen install.
 * @param packageSet - Verified workspace archives for the current build.
 */
export function verifyGeneratedRuntimeLock(contents: string, packageSet: DesktopCorePackageSet): void {
  const lockfile = yaml.load(contents) as RuntimeLock
  prepareRuntimeResolutions(lockfile, packageSet, 'generated')
}

interface RuntimeLock {
  readonly packages: Record<string, {
    readonly version?: string
    readonly resolution: { tarball?: string; integrity?: string }
  }>
}

function prepareRuntimeResolutions(lock: RuntimeLock, packageSet: DesktopCorePackageSet, mode: 'pinned' | 'refresh' | 'generated'): void {
  const local = new Map(packageSet.packages.map((record) => {
    const tarball = `file:${DESKTOP_PACKAGES_DIR}/${record.file}`
    return [`${record.name}@${tarball}`, { tarball, integrity: record.integrity }]
  }))
  for (const [identity, record] of local) {
    const resolution = lock.packages[identity]?.resolution
    const integrity = mode === 'pinned' ? undefined : record.integrity
    if (resolution?.tarball !== record.tarball || resolution.integrity !== integrity) {
      throw new Error(`desktop runtime: ${mode} lock does not match the local archive for ${identity}`)
    }
    // The temporary lock gives pnpm a store index key tied to the current archive bytes.
    if (mode === 'pinned') resolution.integrity = record.integrity
    else if (mode === 'refresh') delete resolution.integrity
  }
  for (const [identity, { resolution }] of Object.entries(lock.packages)) {
    if (!local.has(identity)
      && (resolution.tarball?.startsWith('file:') || typeof resolution.integrity !== 'string' || resolution.integrity === '')) {
      throw new Error(`desktop runtime: ${mode} lock has no verified registry resolution for ${identity}`)
    }
  }
}

function lockVersions(lock: RuntimeLock): Map<string, Set<string>> {
  const versions = new Map<string, Set<string>>()
  for (const [identity, entry] of Object.entries(lock.packages)) {
    const separator = identity.indexOf('@', 1)
    if (separator < 0) throw new Error(`desktop runtime: invalid package identity ${identity}`)
    const name = identity.slice(0, separator)
    const version = entry.version ?? identity.slice(separator + 1)
    let current = versions.get(name)
    if (current === undefined) {
      current = new Set()
      versions.set(name, current)
    }
    current.add(version)
  }
  return versions
}

function runtimeVersionChanges(previous: RuntimeLock, candidate: RuntimeLock): string[] {
  const old = lockVersions(previous)
  const next = lockVersions(candidate)
  const changes: string[] = []
  for (const name of [...new Set([...old.keys(), ...next.keys()])].sort()) {
    const before = [...(old.get(name) ?? [])].sort()
    const after = [...(next.get(name) ?? [])].sort()
    const removed = before.filter(version => !after.includes(version))
    const added = after.filter(version => !before.includes(version))
    if (removed.length === 0 && added.length === 0) continue
    const downgrade = added.some(version => valid(version) !== null
      && removed.some(previousVersion => valid(previousVersion) !== null && lt(version, previousVersion)))
    const transition = `${before.join(', ') || '(absent)'} -> ${after.join(', ') || '(absent)'}`
    changes.push(`${name}: ${transition}${downgrade ? ' [lower version added]' : ''}`)
  }
  return changes
}

/**
 * Save candidates and every resolved version change for review outside the repository's pinned lock.
 * @param pinnedDirectory - Current versioned lock files, read only.
 * @param recordDirectory - This invocation's private packaging record.
 * @param projectRoot - Staged package set and freshly resolved, offline pnpm lock.
 * @param packageSet - Verified workspace archives for this build.
 */
export function recordRuntimeLockRefresh(
  pinnedDirectory: string, recordDirectory: string, projectRoot: string, packageSet: DesktopCorePackageSet,
): void {
  const filename = 'pnpm-lock.yaml'
  const previous = yaml.load(readFileSync(join(pinnedDirectory, filename), 'utf8')) as RuntimeLock
  const generated = readFileSync(join(projectRoot, filename), 'utf8')
  verifyDesktopCoreLockfile(generated, packageSet)
  const candidate = yaml.load(generated) as RuntimeLock
  prepareRuntimeResolutions(candidate, packageSet, 'refresh')
  const digests = packedDependencyDigests(projectRoot, packageSet)
  const changes = runtimeVersionChanges(previous, candidate)
  const report = changes.length === 0 ? 'No package version changes.\n' : changes.join('\n') + '\n'
  const directory = 'runtime-lock-refresh'
  const output = join(recordDirectory, directory)
  mkdirSync(output, { mode: 0o700 })
  const header = '# mac-arm64 Desktop runtime lock. Registry packages retain their integrity.\n'
    + '# Local tarballs are checked against the package set and local-dependencies.json at build time.\n'
  writeFileSync(join(output, filename), header + yaml.dump(candidate, { noRefs: true, lineWidth: -1 }), { mode: 0o600 })
  writeFileSync(join(output, 'local-dependencies.json'), JSON.stringify(digests, null, 2) + '\n', { mode: 0o600 })
  writeFileSync(join(output, 'version-changes.txt'), report, { mode: 0o600 })
  recordPackagingEvent(recordDirectory, { type: 'runtime-lock-refresh', directory, versionChanges: changes.length })
  console.log(`desktop runtime: refresh candidates in ${output}\n${report.trimEnd()}`)
}
