/** Prepare and commit Desktop skill folder imports under the shared user skill root. */
import { cp, lstat, mkdir, mkdtemp, readdir, realpath, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'

export type SkillImportFailure = 'missing-skill' | 'invalid-skill' | 'invalid-folder-name' | 'symbolic-link'
  | 'archive-invalid' | 'archive-unsafe' | 'archive-missing-skill' | 'duplicate-skill' | 'picker-fixture-required' | 'linked-skill' | 'linked-replacement' | 'changed' | 'io'

/** A validation failure safe to return to the Settings confirmation. */
export class SkillImportError extends Error {
  constructor(readonly code: SkillImportFailure, readonly detail?: string, readonly remaining?: number) {
    super(code)
  }
}

type Metadata = { readonly name: string; readonly description: string }
type Describe = (file: string) => Promise<Metadata | undefined>
type Trash = (path: string) => Promise<void>

export interface PreparedSkillFolder extends Metadata {
  readonly folder: string
  readonly path: string
  readonly scripts: number
}

/** Check one name usable as a file or directory component on both Desktop platforms. */
export function validSkillFolderName(name: string): boolean {
  return name.length > 0 && name !== '.' && name !== '..'
    && !/[<>:"/\\|?*\u0000-\u001f]/u.test(name) && !/[ .]$/u.test(name)
    && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/iu.test(name)
    && !name.startsWith('.paperstation-skill-')
}

const SCRIPT_EXTENSION = /\.(?:sh|py|js|ts|ps1|bat|cmd)$/iu

async function statIfPresent(path: string) {
  try { return await lstat(path) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return undefined
  }
}

async function countScripts(root: string, node = root): Promise<number> {
  const info = await lstat(node)
  if (info.isSymbolicLink()) throw new SkillImportError('symbolic-link', relative(dirname(root), node))
  if (info.isFile()) {
    if (info.nlink !== 1) throw new SkillImportError('symbolic-link', relative(dirname(root), node))
    return Number(SCRIPT_EXTENSION.test(node) || (process.platform !== 'win32' && (info.mode & 0o111) !== 0))
  }
  if (!info.isDirectory()) throw new SkillImportError('invalid-skill', relative(dirname(root), node))
  let count = 0
  for (const child of await readdir(node)) count += await countScripts(root, join(node, child))
  return count
}

async function inspectFolder(path: string, folder: string, describe: Describe): Promise<PreparedSkillFolder> {
  if (!validSkillFolderName(folder)) throw new SkillImportError('invalid-folder-name', folder)
  const scripts = await countScripts(path)
  const file = join(path, 'SKILL.md')
  if (!(await statIfPresent(file))?.isFile()) throw new SkillImportError('missing-skill', folder)
  const skill = await describe(file)
  if (skill === undefined) throw new SkillImportError('invalid-skill', folder)
  return { ...skill, path, folder, scripts }
}

/**
 * Inspect one selected skill or a folder containing skill directories. The caller supplies the same parser as discovery.
 * @param selected Absolute path supplied by the system picker.
 * @param describe Reader for the standard skill metadata.
 * @returns The entire validated batch. Failures leave the installed roots untouched.
 */
export async function inspectSkillFolders(selected: string, describe: Describe): Promise<PreparedSkillFolder[]> {
  const folder = basename(selected)
  const info = await lstat(selected)
  if (info.isSymbolicLink()) throw new SkillImportError('symbolic-link', folder)
  if (!info.isDirectory()) throw new SkillImportError('missing-skill', folder)
  const root = await realpath(selected)
  if (await statIfPresent(join(root, 'SKILL.md')) !== undefined) return [await inspectFolder(root, folder, describe)]
  const entries = (await readdir(root, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))
  const skills: PreparedSkillFolder[] = []
  const names = new Set<string>()
  const destinations = new Set<string>()
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    if (entry.isSymbolicLink()) throw new SkillImportError('symbolic-link', entry.name)
    if (!entry.isDirectory()) continue
    const skill = await inspectFolder(join(root, entry.name), entry.name, describe)
    const destination = skill.folder.toLowerCase()
    if (names.has(skill.name) || destinations.has(destination)) throw new SkillImportError('invalid-skill', entry.name)
    names.add(skill.name)
    destinations.add(destination)
    skills.push(skill)
  }
  if (skills.length === 0) throw new SkillImportError('missing-skill', folder)
  return skills
}

/**
 * Resolve a configured skill root, including links managed by the user.
 * @param root Configured user skill directory.
 * @param create Whether to create a missing directory.
 * @returns The canonical path, or undefined when the directory does not exist.
 */
export async function userSkillRoot(root: string, create = false): Promise<string | undefined> {
  if (create && await statIfPresent(root) === undefined) await mkdir(root, { recursive: true })
  try {
    const actual = await realpath(root)
    if (!(await stat(actual)).isDirectory()) throw new SkillImportError('io')
    return actual
  } catch (error) {
    if (!create && (error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
}

/**
 * Resolve a direct managed child of the canonical root. Entries that existed at preview must still be ordinary files or directories.
 * @param root Canonical user skill directory.
 * @param folder Basename of the managed entry.
 * @returns Its canonical path when it exists.
 */
export async function managedSkillEntry(root: string, folder: string): Promise<string | undefined> {
  if (!validSkillFolderName(folder)) throw new SkillImportError('invalid-folder-name', folder)
  if (await realpath(root) !== root) throw new SkillImportError('changed', folder)
  const path = join(root, folder)
  const info = await statIfPresent(path)
  if (info === undefined) return
  if (info.isSymbolicLink()) throw new SkillImportError('symbolic-link', folder)
  const actual = await realpath(path)
  if ((!info.isDirectory() && !info.isFile()) || dirname(actual) !== root) throw new SkillImportError('io')
  return actual
}

/** Install a fully inspected batch and return any previous items the OS could not move to Trash. */
export async function installSkillFolders(options: {
  readonly root: string
  readonly skills: readonly PreparedSkillFolder[]
  readonly replaced: readonly string[]
  readonly describe: Describe
  readonly trash: Trash
}): Promise<{ readonly directory: string; readonly originals: readonly string[] } | undefined> {
  const { skills, replaced, describe, trash } = options
  const before = await statIfPresent(options.root)
  if (before?.isSymbolicLink()) throw new SkillImportError('changed')
  const root = await userSkillRoot(options.root, true)
  if (root === undefined) throw new SkillImportError('io')
  if (before !== undefined && root !== options.root) throw new SkillImportError('changed')
  const stage = await mkdtemp(join(root, '.paperstation-skill-'))
  const fresh = join(stage, 'new')
  const previous = join(stage, 'previous')
  const retired = new Map<string, string>()
  const installed: string[] = []
  try {
    await mkdir(fresh)
    await mkdir(previous)
    for (const skill of skills) {
      const current = await inspectFolder(skill.path, skill.folder, describe)
      if (current.name !== skill.name || current.description !== skill.description || current.scripts !== skill.scripts) {
        throw new SkillImportError('changed', skill.folder)
      }
      const staged = join(fresh, skill.folder)
      await cp(skill.path, staged, {
        recursive: true, dereference: false, verbatimSymlinks: true, errorOnExist: true, force: false,
        filter: async (source) => {
          const info = await lstat(source)
          if (info.isSymbolicLink() || await realpath(source) !== source || (info.isFile() && info.nlink !== 1)) {
            throw new SkillImportError('symbolic-link', relative(dirname(skill.path), source))
          }
          if (!info.isFile() && !info.isDirectory()) throw new SkillImportError('invalid-skill', skill.folder)
          return true
        },
      })
      const copied = await inspectFolder(staged, skill.folder, describe)
      if (copied.name !== skill.name || copied.description !== skill.description || copied.scripts !== skill.scripts) {
        throw new SkillImportError('changed', skill.folder)
      }
      const destination = await managedSkillEntry(root, skill.folder)
      if (destination !== undefined && !replaced.includes(destination)) throw new SkillImportError('changed', skill.folder)
    }
    for (const existing of replaced) {
      const folder = basename(existing)
      const parent = dirname(existing)
      if (await managedSkillEntry(parent, folder) !== existing) throw new SkillImportError('changed', folder)
      const backup = join(previous, String(retired.size))
      await mkdir(backup)
      const moved = join(backup, folder)
      await rename(existing, moved)
      retired.set(existing, moved)
    }
    for (const skill of skills) {
      if (await managedSkillEntry(root, skill.folder) !== undefined) throw new SkillImportError('changed', skill.folder)
      const destination = join(root, skill.folder)
      await rename(join(fresh, skill.folder), destination)
      installed.push(destination)
    }
  } catch (error) {
    const unpublished = await Promise.allSettled(installed.map(path => rename(path, join(fresh, basename(path)))))
    const restored = await Promise.allSettled([...retired].map(async ([original, backup]) => {
      if (await statIfPresent(original) !== undefined) throw new SkillImportError('changed', basename(original))
      await rename(backup, original)
    }))
    const failures = [...unpublished, ...restored].flatMap((result): unknown[] => result.status === 'rejected' ? [result.reason] : [])
    // If rollback failed, the hidden stage may hold the only copy of a previous skill.
    if (failures.length > 0) {
      throw new AggregateError([error, ...failures], 'Could not restore all previous skill folders')
    }
    await rm(stage, { recursive: true, force: true })
    throw error
  }

  // After publication, each successful Trash move is independent and can't be rolled back.
  // Keep any remaining originals in the recovery directory if the OS rejects a move.
  const originals: string[] = []
  for (const [original, backup] of retired) {
    try { await trash(backup) }
    catch { originals.push(original) }
  }
  if (originals.length > 0) return { directory: previous, originals }
  await rm(stage, { recursive: true, force: true })
}
