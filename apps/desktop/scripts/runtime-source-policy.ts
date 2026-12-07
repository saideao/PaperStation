import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { missingPackedExports } from '../../../scripts/release/packed-exports.ts'

interface SourceTrim {
  version: string
  keep: readonly string[]
}

/** Only versions whose published JS and dynamic entry points have been audited. */
export const runtimeSourceTrims = {
  openai: { version: '7.19.0', keep: ['src/internal/auth/x509-transport-state.cts'] },
  '@anthropic-ai/sdk': { version: '0.129.0', keep: [] },
  minisearch: { version: '7.2.0', keep: [] },
} satisfies Record<string, SourceTrim>

export type RuntimeSourcePackage = keyof typeof runtimeSourceTrims

interface Manifest {
  name?: string
  version?: string
  main?: string
  module?: string
  exports?: unknown
  imports?: Record<string, unknown>
}

// The union of the bundled Electron Node import and require conditions.
const runtimeConditions = new Set(['node', 'node-addons', 'module-sync', 'import', 'require', 'default'])

function collectTargets(value: unknown, targets: Set<string>): void {
  if (typeof value === 'string') {
    if (value.startsWith('./')) targets.add(value)
  } else if (Array.isArray(value)) {
    for (const item of value) collectTargets(item, targets)
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      if (key.startsWith('.') || key.startsWith('#') || runtimeConditions.has(key)) collectTargets(item, targets)
    }
  }
}

function activeTargets(manifest: Manifest): Set<string> {
  const targets = new Set<string>()
  for (const entry of [manifest.main, manifest.module]) {
    if (entry !== undefined) targets.add(entry.startsWith('./') ? entry : './' + entry)
  }
  // Keep even shadowed fallbacks under these conditions.
  collectTargets(manifest.exports, targets)
  collectTargets(manifest.imports, targets)
  return targets
}

/**
 * Find the removable sources and check all active exports and local import aliases, including
 * wildcard targets. Node package targets cannot escape their own package into these sources.
 */
export function planRuntimeSourceTrim(name: RuntimeSourcePackage, manifest: Manifest, files: readonly string[]): string[] {
  const policy = runtimeSourceTrims[name]
  if (manifest.name !== name || manifest.version !== policy.version) return []
  if (manifest.exports === undefined) throw new Error(`desktop runtime: audited ${name} package lost its export map`)
  const keep: readonly string[] = policy.keep
  const sources = files.filter(file => file.startsWith('src/') && /(?<!\.d)\.[cm]?tsx?$/u.test(file)
    && !file.split('/').includes('node_modules') && !keep.includes(file))
  const omitted = new Set(sources)
  const removedEntries = sources.map(file => 'package/' + file)
  const retainedEntries = files.filter(file => !omitted.has(file)).map(file => 'package/' + file)
  for (const target of activeTargets(manifest)) {
    if (missingPackedExports(target, removedEntries).length === 0 || missingPackedExports(target, retainedEntries).length !== 0) {
      throw new Error(`desktop runtime: ${name} entry ${target} would resolve to a removed or missing file`)
    }
  }
  for (const file of keep) {
    if (!files.includes(file)) throw new Error(`desktop runtime: ${name} is missing declared type entry ${file}`)
  }
  return sources
}

/** The prepared runtime uses hoisted packages. Trim these exact roots only. */
export function runtimeSourceOmissions(modules: string): Set<string> {
  const omissions = new Set<string>()
  for (const name of Object.keys(runtimeSourceTrims) as RuntimeSourcePackage[]) {
    const root = join(modules, name)
    const manifestPath = join(root, 'package.json')
    if (!existsSync(manifestPath)) continue
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest
    if (manifest.version !== runtimeSourceTrims[name].version) continue
    const files = readdirSync(root, { recursive: true, withFileTypes: true })
      .filter(entry => !entry.isDirectory())
      .map(entry => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
    for (const source of planRuntimeSourceTrim(name, manifest, files)) omissions.add(join(name, source))
  }
  return omissions
}
