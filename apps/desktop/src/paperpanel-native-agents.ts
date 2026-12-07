/** Native-Agent operations are available to the owning Desktop document only. */
import { isAbsolute } from 'node:path'
import { dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { paperPanelDevConfig } from './paperpanel-dev-mode.ts'
import { openNativeLogin } from './paperpanel-native-login.ts'
import { RELEASE_BUILD } from './paperpanel-release.ts'
import { paperPanelTestProjectDirectory } from './paperpanel-test-copy.ts'

// Change either build policy and rebuild Desktop to roll back that release surface.
const releaseAgentPolicy: Readonly<{ nativeAgents: boolean; paperSidebar: boolean }> = {
  nativeAgents: true, paperSidebar: true,
}
const releaseHost = RELEASE_BUILD || process.env.PAPERPANEL_RELEASE === '1'
const supportedReleasePlatform = process.platform === 'darwin' || process.platform === 'win32'

/** Supported release Hosts enable Agent mode. Development and test Hosts may opt in at launch. */
export const nativeAgentsEnabled = releaseHost
  ? releaseAgentPolicy.nativeAgents && supportedReleasePlatform
  : process.env.PAPERPANEL_NATIVE_AGENTS === '1' || paperPanelDevConfig()?.nativeAgents === true

/** Main marks approved release Hosts, including a test copy configured to impersonate one. */
export const paperNativeAgentsReleaseEnabled = releaseHost && nativeAgentsEnabled && releaseAgentPolicy.paperSidebar
export const NATIVE_AGENTS_CHANNEL = 'paperpanel-native-agents'
export const NATIVE_AGENTS_ARGUMENT = '--pp-native-agents'

const invalid = { ok: false, error: { code: 'INVALID_REQUEST', messageKey: 'nativeAgent.error.INVALID_REQUEST', retryable: false } } as const
const unavailable = { ok: false, error: { code: 'IO_FAILURE', messageKey: 'nativeAgent.error.IO_FAILURE', retryable: true } } as const

const operations = new Set([
  'providers.probe', 'providers.beginLogin', 'providers.cancelLogin', 'providers.setApiKey', 'providers.clearApiKey',
  'models.create',
  'workspaces.classify', 'projects.open', 'conversations.listByWorkspace', 'conversations.search', 'conversations.setArchived',
  'conversations.list', 'history.preview', 'history.list', 'conversations.create', 'openHistory', 'legacy.read', 'continueLegacy', 'fork', 'forget', 'conversations.read', 'conversations.discard',
  'readEvents', 'prompt', 'cancel', 'draftConfig.warm', 'draftConfig.catalog', 'prepareConfig', 'setConfig', 'respondPermission', 'respondInput',
  'paper.available', 'paper.observe',
  'paper.conversations.list', 'paper.conversations.create', 'paper.conversations.read', 'paper.conversations.discard',
  'paper.forget', 'paper.readEvents', 'paper.prompt', 'paper.cancel', 'paper.recheck', 'paper.draftConfig.catalog', 'paper.prepareConfig',
  'paper.setConfig', 'paper.respondPermission', 'paper.respondInput', 'paper.action.confirm', 'paper.action.dismiss',
])

/**
 * Connect the app document to the native Agent Host's request namespace.
 * @param assertSender Confirms that the sender is the owning application document.
 * @param ask One call to the current Desktop Host.
 */
export function installNativeAgentBridge(
  assertSender: (event: IpcMainInvokeEvent) => BrowserWindow,
  ask: (op: string, args: Record<string, unknown>) => Promise<unknown>,
): void {
  if (!nativeAgentsEnabled) return
  const paperObservers = new WeakSet<BrowserWindow>()
  ipcMain.handle(NATIVE_AGENTS_CHANNEL, async (event, op: unknown, args: unknown) => {
    const window = assertSender(event)
    try {
      if (op === 'projects.pick') {
        const fixture = paperPanelTestProjectDirectory()
        if (fixture !== undefined) {
          return isAbsolute(fixture) ? await ask('nativeAgents.registerProject', { cwd: fixture }) : invalid
        }
        const picked = await dialog.showOpenDialog(window, { properties: ['openDirectory'] })
        const cwd = picked.filePaths[0]
        return picked.canceled || cwd === undefined ? { ok: true, value: null } : await ask('nativeAgents.registerProject', { cwd })
      }
      if (typeof op !== 'string' || !operations.has(op) || typeof args !== 'object' || args === null || Array.isArray(args)) {
        return invalid
      }
      if (op === 'paper.observe') {
        if (!('paperId' in args) || (args.paperId !== null && typeof args.paperId !== 'string') || Object.keys(args).length !== 1) return invalid
        if (!paperObservers.has(window)) {
          paperObservers.add(window)
          const windowId = window.id
          window.once('closed', () => { void ask('nativeAgents.paper.observe', { windowId, paperId: null }).catch(() => undefined) })
        }
        return await ask('nativeAgents.paper.observe', { windowId: window.id, paperId: args.paperId })
      }
      const result = await ask('nativeAgents.' + op, args as Record<string, unknown>)
      if (op !== 'providers.beginLogin' || typeof result !== 'object' || result === null || !('ok' in result) || result.ok !== true) {
        return result
      }
      const value = 'value' in result ? result.value : undefined
      if (typeof value !== 'object' || value === null || !('loginId' in value) || typeof value.loginId !== 'string') return invalid
      const { loginId } = value
      if ('target' in value) {
        const providerId = 'providerId' in args ? args.providerId : undefined
        try {
          await openNativeLogin(value.target, async () => {
            const launched = await ask('nativeAgents.openWindowsConsole', { providerId, loginId })
            if (typeof launched !== 'object' || launched === null || !('ok' in launched) || launched.ok !== true) {
              throw new Error('Native console is unavailable')
            }
          })
        } catch (error) {
          await ask('nativeAgents.providers.cancelLogin', { providerId, loginId }).catch(() => undefined)
          throw error
        }
      }
      return { ok: true, value: { loginId } }
    } catch (_error) {
      return unavailable
    }
  })
  ipcMain.handle('paperpanel-native-agent-images', async (event, op: unknown, args: unknown) => {
    assertSender(event)
    if (op !== 'checkImages' && op !== 'promptWithImages') return invalid
    if (typeof args !== 'object' || args === null || !('paths' in args) || !Array.isArray(args.paths)
      || args.paths.some(path => typeof path !== 'string' || !isAbsolute(path))) return {
      ok: false, error: { code: 'ATTACHMENT_UNSUPPORTED', messageKey: 'nativeAgent.error.ATTACHMENT_UNSUPPORTED', retryable: false },
    }
    try { return await ask('nativeAgents.' + op, args) }
    catch (_error) { return unavailable }
  })
}
