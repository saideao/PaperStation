/**
 * PaperPanel: test copies stay out of the owner's way. With PAPERPANEL_TEST_COPY=1 every window is titled
 * 「【测试副本】…」, never takes focus, sits off screen, is transparent and lets every click through; CDP
 * screenshots still capture the page, which renders as usual. Native dialogs (message boxes, file
 * pickers) are never shown: they would appear on the owner's screen; each is answered with its cancel choice and
 * logged. Its workspaces and imported papers live inside its own data directory, never in
 * the owner's Documents. Nothing about sign-in or permissions changes.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import { app, dialog, type BrowserWindow, type MessageBoxOptions } from 'electron'

/** Directory chosen by the isolated test, available to both workspace picker paths. */
export function paperPanelTestProjectDirectory(): string | undefined {
  if (process.env.PAPERPANEL_BUILD === 'release') return undefined
  if (process.env.PAPERPANEL_RELEASE === '1' || process.env.PAPERPANEL_TEST_COPY !== '1'
    || process.env.PAPERPANEL_NATIVE_AGENTS_FIXTURE_MODE !== '1') return undefined
  return process.env.PAPERPANEL_TEST_NATIVE_AGENTS_PROJECT
}

const PREFIX = '【测试副本】'

function quiet(window: BrowserWindow): void {
  window.setTitle(PREFIX + window.getTitle())
  window.on('page-title-updated', (event, title) => {
    event.preventDefault()
    window.setTitle(title.startsWith(PREFIX) ? title : PREFIX + title)
  })
  window.show = () => { window.showInactive() }
  window.focus = () => {}
  window.setOpacity(0)
  window.setIgnoreMouseEvents(true)
  const away = () => {
    const [x, y] = window.getPosition()
    if (x !== -20_000 || y !== -20_000) window.setPosition(-20_000, -20_000)
  }
  away()
  // The app restores and centres windows after creation; send them back each time.
  for (const event of ['show', 'move', 'resize', 'ready-to-show'] as const) window.on(event as 'show', away)
}

/** A native dialog a test copy refused to show: answered with its cancel button, written to the log. */
function refused<T>(kind: string, options: unknown, answer: T): Promise<T> {
  const message = typeof options === 'object' && options !== null && 'message' in options ? options.message : ''
  const title = typeof message === 'string' ? message : ''
  console.warn(`PaperPanel test copy: ${kind} not shown${title === '' ? '' : `: ${title}`}`)
  return Promise.resolve(answer)
}

function quietDialogs(): void {
  const optionsOf = (args: unknown[]): MessageBoxOptions => (args.length > 1 ? args[1] : args[0]) as MessageBoxOptions
  const box = (...args: unknown[]) => {
    const options = optionsOf(args)
    return refused('message box', options, { response: options.cancelId ?? 0, checkboxChecked: false })
  }
  const boxSync = (...args: unknown[]) => {
    const options = optionsOf(args)
    void refused('message box', options, 0)
    return options.cancelId ?? 0
  }
  const open = (...args: unknown[]) => refused('open dialog', args.at(-1), { canceled: true, filePaths: [] })
  const save = (...args: unknown[]) => refused('save dialog', args.at(-1), { canceled: true, filePath: '' })
  Object.assign(dialog, {
    showMessageBox: box, showMessageBoxSync: boxSync, showOpenDialog: open, showSaveDialog: save,
    showErrorBox: (title: string) => { void refused('error box', { message: title }, undefined) },
  })
}

/** Apply to every window this process creates, when the environment asks for it. */
export function installPaperPanelTestCopyWindows(quitWithoutConfirmation: () => void): void {
  if (process.env.PAPERPANEL_TEST_COPY !== '1') return
  app.on('browser-window-created', (_event, window) => { quiet(window) })
  quietDialogs()
  // A test copy is stopped by its pid: quit at once, never ask whether running tasks may be interrupted.
  process.on('SIGTERM', quitWithoutConfirmation)
}

interface WorkspaceStore { tables?: { workspaces?: Record<string, { path: string }> } }

/**
 * Keep a test copy's files inside its data directory: the default workspace the Host creates, imported papers,
 * and any workspace an earlier run registered under Documents (re-pointed before the Host starts).
 * @param dataDir - the test copy's data directory.
 * @param dshHome - harness home inside it.
 * @param documents - the account's Documents directory, which a test copy must not use.
 */
export function keepPaperPanelTestFilesInDataDir(dataDir: string, dshHome: string, documents: string): void {
  if (process.env.PAPERPANEL_TEST_COPY !== '1') return
  const root = join(dataDir, 'test-workspace')
  mkdirSync(root, { recursive: true })
  process.env.PAPERPANEL_TEST_WORKSPACE_ROOT = root
  process.env.PAPERPANEL_PAPERS_ROOT ??= join(dataDir, 'test-papers')
  const file = join(dshHome, 'storages', 'workspace.json')
  if (!existsSync(file)) return
  const store = JSON.parse(readFileSync(file, 'utf8')) as WorkspaceStore
  let changed = false
  for (const row of Object.values(store.tables?.workspaces ?? {})) {
    if (row.path !== documents && !row.path.startsWith(documents + sep)) continue
    row.path = join(root, basename(row.path))
    mkdirSync(row.path, { recursive: true })
    changed = true
  }
  if (!changed) return
  const temp = join(dirname(file), `.workspace.json.${String(process.pid)}.tmp`)
  writeFileSync(temp, JSON.stringify(store))
  renameSync(temp, file)
}
