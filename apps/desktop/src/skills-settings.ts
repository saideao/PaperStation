/** Native directory selection and user-owned filesystem operations for the Skills settings page. */
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdtemp, open, readdir, realpath, rm, stat } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path'
import { dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { resolveAgentsHome, resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { describeSkillDocument } from '@deepseek-ai/dsh-skill-filesystem'
import type { DesktopSkillPreview, DesktopSkillResult, DesktopSkillRow } from '@deepseek-ai/dsh-client-ui-settings-general/types'
import { z } from 'zod'
import { TEST_BUILD } from './paperpanel-release.ts'
import { unpackSkillArchive } from './skills-archive.ts'
import {
  inspectSkillFolders, installSkillFolders, managedSkillEntry, SkillImportError, userSkillRoot, validSkillFolderName,
  type PreparedSkillFolder,
} from './skills-installation.ts'

const selectionPaths = z.array(z.string()).min(1)
const selectionNames = z.array(z.string()).min(1)
const metadata = z.object({ name: z.string(), description: z.string() })
const catalogResponse = z.object({
  builtIn: z.array(metadata),
  user: z.array(metadata.extend({ path: z.string(), source: z.enum(['user-agents', 'user-dsh']) })),
})

type Installed = DesktopSkillRow & { readonly id: string; readonly path: string }
type Preview = {
  readonly token: string
  readonly skills: readonly PreparedSkillFolder[]
  readonly replaced: ReadonlyMap<string, readonly string[]>
  readonly root: string
  readonly staging: readonly string[]
  unbind(): void
}

async function describe(file: string) {
  const entry = await lstat(file)
  if (!entry.isFile() || entry.size > 1024 * 1024) return
  const handle = await open(file, constants.O_RDONLY | ((constants as { readonly O_NOFOLLOW?: number }).O_NOFOLLOW ?? 0))
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.dev !== entry.dev || info.ino !== entry.ino || info.size !== entry.size) return
    return describeSkillDocument(await handle.readFile('utf8'))
  } finally { await handle.close() }
}

async function installedRows(root: string | undefined, prefix: string, known: ReadonlyMap<string, DesktopSkillRow>): Promise<Installed[]> {
  if (root === undefined) return []
  const installed: Installed[] = []
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!validSkillFolderName(entry.name) || entry.name.startsWith('.')) continue
    const path = join(root, entry.name)
    const id = `${prefix}:${entry.name}`
    if (entry.isSymbolicLink()) {
      const target = await stat(path).catch(() => undefined)
      const file = target?.isDirectory() ? join(path, 'SKILL.md') : entry.name.endsWith('.md') ? path : undefined
      if (file === undefined) continue
      const actual = await realpath(file).catch(() => undefined)
      const candidate = actual === undefined ? undefined : known.get(actual) ?? known.get(file)
      const linkedTarget = await realpath(path).catch(() => undefined)
      installed.push({ ...(candidate ?? { name: entry.name }), id, path, linked: true,
        ...(linkedTarget === undefined ? {} : { linkedTarget }) })
      continue
    }
    if (!entry.isDirectory() && !(entry.isFile() && entry.name.endsWith('.md'))) continue
    const document = entry.isDirectory() ? join(path, 'SKILL.md') : path
    const candidate = known.get(document)
    if (candidate !== undefined) {
      installed.push({ ...candidate, id, path })
      continue
    }
    const file = await lstat(document).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      return undefined
    })
    // Discovery returns only the winner. Other copies still participate in replacement.
    const duplicate = file?.isFile() ? await describe(document) : undefined
    installed.push(duplicate === undefined
      ? { name: entry.name, invalid: file === undefined ? 'missing-skill' : 'invalid-skill', id, path }
      : { ...duplicate, id, path })
  }
  return installed
}

function replacements(root: string, installed: readonly Installed[], skills: readonly PreparedSkillFolder[]): string[] {
  const names = new Set(skills.map(skill => skill.name))
  const destinations = new Set(skills.map(skill => skill.folder.toLowerCase()))
  const matching = installed.filter(item => (item.invalid === undefined && names.has(item.name))
    || (dirname(item.path) === root && destinations.has(basename(item.path).toLowerCase())))
  const linked = matching.find(item => item.linked === true)
  if (linked !== undefined) throw new SkillImportError('linked-replacement', linked.name, skills.length - 1)
  return matching.map(item => item.path).sort()
}

/**
 * Bind Skills settings to the owning renderer. Renderer calls carry confirmation IDs and managed entry IDs.
 * @param owner Verifies the requesting frame and returns its window.
 * @param environment The current Desktop Host environment.
 * @param loadCatalog Reads the Host's existing skill catalog.
 */
export function installDesktopSkillsSettings(
  owner: (event: IpcMainInvokeEvent) => BrowserWindow,
  environment: () => NodeJS.ProcessEnv,
  loadCatalog: () => Promise<unknown>,
): void {
  let pending: Preview | undefined
  let lastRecovery: { readonly id: string; readonly directory: string } | undefined
  let queue: Promise<unknown> = Promise.resolve()
  const roots = () => {
    const env = environment()
    return { agents: join(resolveAgentsHome(undefined, env), 'skills'), dsh: join(resolveDshHome(undefined, env), 'skills') }
  }
  const displayLocation = async (directory: string): Promise<{ displayDirectory?: string }> => {
    if (process.platform !== 'darwin') return {}
    const home = environment().HOME ?? homedir()
    const actualHome = await realpath(home).catch(() => home)
    const subdirectory = relative(actualHome, directory)
    if (isAbsolute(subdirectory) || subdirectory === '..' || subdirectory.startsWith(`..${sep}`)) return {}
    return { displayDirectory: subdirectory === '' ? '~' : `~/${subdirectory}` }
  }
  const inventory = async () => {
    const { user, builtIn } = catalogResponse.parse(await loadCatalog())
    const known = new Map(user.map(item => [item.path, { name: item.name, description: item.description }]))
    const paths = roots()
    const [dsh, agents] = await Promise.all([userSkillRoot(paths.dsh), userSkillRoot(paths.agents)])
    const installed = await installedRows(dsh, 'dsh', known)
    if (agents !== dsh) installed.push(...await installedRows(agents, 'agents', known))
    return { installed, builtIn, agents: agents ?? paths.agents }
  }

  function takePreview(token?: string): Preview | undefined {
    const current = pending
    if (current === undefined || (token !== undefined && current.token !== token)) return undefined
    pending = undefined
    current.unbind()
    return current
  }

  async function cleanup(staging: readonly string[]): Promise<void> {
    await Promise.allSettled(staging.map(directory => rm(directory, { recursive: true, force: true })))
  }

  async function clearPreview(token?: string): Promise<void> {
    const current = takePreview(token)
    if (current !== undefined) await cleanup(current.staging)
  }

  async function prepare(window: BrowserWindow, selected: readonly string[], dropped: boolean): Promise<DesktopSkillPreview | null> {
    if (selected.length === 0) return null
    const sources: { source: string; archive: boolean }[] = []
    for (const source of new Set(selected)) {
      if (!isAbsolute(source)) {
        if (dropped) return null
        throw new SkillImportError('io')
      }
      const entry = await lstat(source)
      if (entry.isSymbolicLink()) throw new SkillImportError('symbolic-link', basename(source))
      if (entry.isDirectory()) sources.push({ source, archive: false })
      else if (entry.isFile() && extname(source).toLowerCase() === '.zip') sources.push({ source, archive: true })
      else if (dropped) return null
      else throw new SkillImportError('missing-skill', basename(source))
    }
    const skills: PreparedSkillFolder[] = []
    const staging: string[] = []
    try {
      const names = new Set<string>()
      const destinations = new Set<string>()
      for (const source of sources) {
        let directory = source.source
        if (source.archive) {
          const stage = await mkdtemp(join(await realpath(tmpdir()), 'paperstation-skill-preview-'))
          staging.push(stage)
          directory = await unpackSkillArchive(directory, stage)
        }
        const inspected = await inspectSkillFolders(directory, describe).catch((error: unknown) => {
          if (source.archive && error instanceof SkillImportError && error.code === 'missing-skill') {
            throw new SkillImportError('archive-missing-skill')
          }
          throw error
        })
        for (const skill of inspected) {
          const destination = skill.folder.normalize('NFC').toLowerCase()
          if (names.has(skill.name) || destinations.has(destination)) throw new SkillImportError('duplicate-skill', skill.name)
          names.add(skill.name)
          destinations.add(destination)
          skills.push(skill)
        }
      }
      const { installed, agents } = await inventory()
      replacements(agents, installed, skills)
      const replaced = new Map(skills.map(skill => [skill.name, replacements(agents, installed, [skill])]))
      const token = randomUUID()
      const preview: DesktopSkillPreview = {
        id: token,
        installDirectory: agents,
        ...await displayLocation(agents),
        skills: skills.map(({ name, description, scripts }) => ({
          name, description, scripts, replacesExisting: (replaced.get(name)?.length ?? 0) > 0,
        })),
      }
      const onClosed = () => {
        queue = queue.then(() => clearPreview(token)).catch(() => undefined)
      }
      if (window.isDestroyed()) {
        await cleanup(staging)
        return null
      }
      window.once('closed', onClosed)
      pending = { token, skills, replaced, root: agents, staging, unbind: () => { window.removeListener('closed', onClosed) } }
      return preview
    } catch (error) {
      await cleanup(staging)
      throw error
    }
  }

  async function pick(window: BrowserWindow, mode: unknown): Promise<readonly string[]> {
    if (TEST_BUILD) {
      if (process.env.PAPERPANEL_TEST_COPY === '1') {
        const fixtures = process.env.PAPERPANEL_TEST_SKILLS_IMPORT_PATHS
        if (fixtures !== undefined) return selectionPaths.parse(JSON.parse(fixtures))
        const fixture = process.env.PAPERPANEL_TEST_SKILLS_IMPORT_FOLDER
        if (fixture !== undefined) return [fixture]
      }
      throw new SkillImportError('picker-fixture-required')
    }
    const selection = mode ?? (process.platform === 'darwin' ? 'mixed' : 'folder')
    const properties: Electron.OpenDialogOptions['properties'] = ['multiSelections']
    if (selection !== 'folder') properties.push('openFile')
    if (selection !== 'archive') properties.push('openDirectory')
    const picked = await dialog.showOpenDialog(window, {
      properties, ...(selection === 'folder' ? {} : { filters: [{ name: 'ZIP', extensions: ['zip'] }] }),
    })
    return picked.canceled ? [] : picked.filePaths
  }

  async function dispatch(window: BrowserWindow, operation: string, id: unknown, selection: unknown): Promise<DesktopSkillResult<unknown>> {
    try {
      switch (operation) {
        case 'list': {
          const { installed, builtIn, agents } = await inventory()
          const builtInNames = new Set(builtIn.map(skill => skill.name))
          const installedNames = new Set(installed.filter(skill => skill.invalid === undefined).map(skill => skill.name))
          const winners = new Map<string, DesktopSkillRow>()
          for (const { path: _path, ...skill } of installed) {
            const key = skill.invalid === undefined && skill.linked !== true ? `skill:${skill.name}` : `row:${skill.id}`
            if (!winners.has(key)) {
              winners.set(key, { ...skill, shadowsBuiltIn: skill.invalid === undefined && builtInNames.has(skill.name) })
            }
          }
          const byName = (left: DesktopSkillRow, right: DesktopSkillRow) => left.name.localeCompare(right.name)
          return { ok: true, value: {
            installed: [...winners.values()].sort(byName),
            builtIn: builtIn.filter(skill => !installedNames.has(skill.name)).sort(byName),
            installDirectory: agents,
          } }
        }
        case 'select':
        case 'drop': {
          await clearPreview()
          const selected = operation === 'select' ? await pick(window, id) : selectionPaths.parse(id)
          return { ok: true, value: await prepare(window, selected, operation === 'drop') }
        }
        case 'cancel': {
          if (typeof id === 'string') await clearPreview(id)
          return { ok: true, value: null }
        }
        case 'install': {
          const approved = typeof id === 'string' ? takePreview(id) : undefined
          if (approved === undefined) throw new SkillImportError('changed')
          try {
            const names = selection === undefined ? approved.skills.map(skill => skill.name) : selectionNames.parse(selection)
            const wanted = new Set(names)
            const skills = approved.skills.filter(skill => wanted.has(skill.name))
            if (skills.length !== wanted.size || wanted.size !== names.length) throw new SkillImportError('changed')
            const { installed, agents } = await inventory()
            if (approved.root !== agents) throw new SkillImportError('changed')
            const replaced = replacements(agents, installed, skills)
            const expected = [...new Set(skills.flatMap(skill => approved.replaced.get(skill.name) ?? []))].sort()
            if (JSON.stringify(expected) !== JSON.stringify(replaced)) throw new SkillImportError('changed')
            const recovery = await installSkillFolders({
              root: agents, skills, replaced, describe,
              trash: async (path) => {
                if (TEST_BUILD && process.env.PAPERPANEL_TEST_COPY === '1' && process.env.PAPERPANEL_TEST_SKILLS_TRASH_FAILURE === '1') {
                  throw new SkillImportError('io')
                }
                await shell.trashItem(path)
              },
            })
            const installedNames = skills.map(skill => skill.name)
            if (recovery === undefined) return { ok: true, value: { names: installedNames } }
            lastRecovery = { id: approved.token, directory: recovery.directory }
            const previousNames = recovery.originals.map(path => installed.find(item => item.path === path)?.name ?? basename(path))
            return { ok: true, value: {
              names: installedNames, recovery: { ...lastRecovery, ...await displayLocation(recovery.directory), names: previousNames },
            } }
          } finally { await cleanup(approved.staging) }
        }
        case 'show-recovery': {
          const recovery = lastRecovery
          if (recovery === undefined || id !== recovery.id) throw new SkillImportError('changed')
          if (await realpath(recovery.directory) !== recovery.directory || !(await lstat(recovery.directory)).isDirectory()
            || await shell.openPath(recovery.directory) !== '') throw new SkillImportError('io')
          return { ok: true, value: null }
        }
        case 'show':
        case 'uninstall': {
          if (operation === 'show' && id === undefined) {
            const root = await userSkillRoot(roots().agents, true)
            if (root === undefined || await shell.openPath(root) !== '') throw new SkillImportError('io')
            return { ok: true, value: null }
          }
          const { installed } = await inventory()
          const row = installed.find(item => item.id === id)
          if (row === undefined) throw new SkillImportError('changed')
          if (row.linked === true) {
            if (operation === 'uninstall') throw new SkillImportError('linked-skill', row.name)
            shell.showItemInFolder(row.path)
            return { ok: true, value: null }
          }
          const path = await managedSkillEntry(dirname(row.path), basename(row.path))
          if (path === undefined) throw new SkillImportError('changed')
          if (operation === 'show') shell.showItemInFolder(path)
          else await shell.trashItem(path)
          return { ok: true, value: null }
        }
        default: throw new SkillImportError('io')
      }
    } catch (error) {
      if (error instanceof SkillImportError) {
        return { ok: false, code: error.code, ...(error.detail === undefined ? {} : { detail: error.detail }),
          ...(error.remaining === undefined ? {} : { remaining: error.remaining }) }
      }
      return { ok: false, code: 'io' }
    }
  }
  ipcMain.handle('paperstation-skills', (event, op: unknown, id?: unknown, selection?: unknown) => {
    const window = owner(event)
    if (typeof op !== 'string') return { ok: false, code: 'io' }
    const result = queue.then(() => dispatch(window, op, id, selection))
    queue = result.catch(() => undefined)
    return result
  })
}
