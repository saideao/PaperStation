/** Launch the Desktop profile through the Web application and report its URL to Electron. */

import { delimiter, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { PluginOperationRunId } from '@deepseek-ai/dsh-plugin-manager/diagnostic'
import { formatFatalDiagnostic } from './fatal-diagnostic.ts'
import { loadLayeredEnv, loadProfileDirectory, reportSkippedBundles } from '@deepseek-ai/dsh-app-boot'
import { runProfile } from '@deepseek-ai/dsh/profile-boot'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-deepseek-account'
import { localDragResource } from './file-drag.ts'
// PaperPanel: papers for the paper page (paperpanel-notes/upstream-patches.md).
import { PaperSidebarManuscript } from '@paperpanel/core'
import { ensureShared, handlePaperPanelMessage } from './paperpanel/messages.ts'
// PaperPanel: native Agent conversations use the Desktop IPC carrier with an independent service.
import { nativeAgentOperation } from './paperpanel/native-agents/ipc.ts'
import { createNativeAgentDrivers } from './paperpanel/native-agents/drivers.ts'
import { nativeAgentKeys } from './paperpanel/native-agents/keys.ts'
import { legacyNativeReference } from './paperpanel/runtime/cli-conversation.ts'
import { sidebarAgentEnabled, sidebarAgentOperation } from './paperpanel/native-agents/sidebar-ipc.ts'
import { NativeAgentSidebarService } from './paperpanel/native-agents/sidebar-service.ts'
import { NativeAgentService } from './paperpanel/native-agents/service.ts'
import { NativeAgentWorkspaces } from './paperpanel/native-agents/workspaces.ts'
import { NativeAgentWorkspaceConversations } from './paperpanel/native-agents/workspace-conversations.ts'
import { NativeAgentStore } from './paperpanel/native-agents/store.ts'
import { exitWhenOrphaned } from './paperpanel/orphan-exit.ts'
import { installSessionTempContext, type SessionTempDirectories } from './paperpanel/session-temp.ts'
import { registerPaperPanelPresets } from './paperpanel/presets.ts'
import { installDevDeepSeek } from './paperpanel/dev-deepseek.ts'
import { installRequestLog, installSeedHistory } from './paperpanel/test-hooks.ts'
import { installLegacyPrompts } from './paperpanel/legacy-prompts.ts'
import { installMalformedRetryNotes } from './paperpanel/tool-args-retry.ts'
import { installUsage } from './paperpanel/usage.ts'

// PaperPanel: conversations are condensed with the Chinese instruction written for PaperPanel's users.
process.env.PAPERPANEL_COMPACTION_TEXTS ??= '1'

import { installDesktopUpdateTaskControl } from './update-tasks.ts'
import { installDesktopQuitInspection } from './quit-inspection.ts'
import { installPlatformSessionPublisher } from './platform-session.ts'
import { installOperationDiagnostics } from './operation-diagnostics.ts'
import type {} from '@deepseek-ai/dsh-api-session-controller'

async function main(): Promise<void> {
  const runId = randomUUID() as PluginOperationRunId
  if (process.connected) process.send?.({ type: 'starting', runId }, (error) => { if (error !== null) console.error(error) })
  const runtimeDir = process.argv[2] as string
  const projectDir = process.argv[3] as string
  // Set before the launch-environment snapshot and profile evaluation; empty means the payload sits beside the runtime directory.
  process.env.DSH_PRIMARY_RUNTIME = process.argv[4] || join(runtimeDir, '..', 'runtime', 'primary-runtime')
  const installAnchor = join(runtimeDir, 'node_modules', '@deepseek-ai', 'dsh', 'package.json')
  const profile = loadProfileDirectory('dsh', projectDir, installAnchor)
  reportSkippedBundles('dsh', profile)
  const application = runProfile({
    environment: loadLayeredEnv('dsh'),
    profile: 'desktop',
    resolvedProfile: {
      profile, installAnchor,
      ...(process.env.DSH_DESKTOP_MANAGED_HOME === '1' ? { managedHome: true } : {}),
    },
    patchFiles: [],
    args: ['--no-open', '--host', '127.0.0.1', '--port', '0'],
    ...(process.argv[5] === undefined ? {} : {
      packageManager: {
        command: process.execPath,
        args: ['--expose-internals', process.argv[5]],
        env: {
          ELECTRON_RUN_AS_NODE: '1',
          DSH_DESKTOP_NODE_EXECUTABLE: process.execPath,
          PATH: `${process.argv[6] ?? ''}${delimiter}${process.env.PATH ?? ''}`,
        },
      },
    }),
  })
  const nativeAgents = (() => {
    const home = process.env.DSH_HOME
    if (process.env.PAPERPANEL_NATIVE_AGENTS !== '1' || !home) return undefined
    const keys = nativeAgentKeys(() => application.then(result => result.ctx))
    const store = new NativeAgentStore(home)
    return new NativeAgentService(store, createNativeAgentDrivers(process.env, keys), keys,
      async id => legacyNativeReference((await application).ctx, id, (sessionId, revision) =>
        store.legacyPreview(sessionId, revision)?.selection),
      join(home, 'native-agent-model-catalog-v1.json'))
  })()
  const agentWorkspaces = nativeAgents === undefined ? undefined : (() => {
    const context = async () => (await application).ctx
    const registry = new NativeAgentWorkspaces(nativeAgents.store, context)
    return { registry, conversations: new NativeAgentWorkspaceConversations(nativeAgents.store, registry, context) }
  })()
  let stopping: Promise<void> | undefined
  let sessionTemp: SessionTempDirectories | undefined
  let sidebarAgents: Promise<NativeAgentSidebarService> | undefined
  async function paperAgentService(): Promise<NativeAgentSidebarService | undefined> {
    const home = process.env.DSH_HOME
    if (stopping !== undefined || nativeAgents === undefined || !home || !sidebarAgentEnabled(process.env)) return undefined
    sidebarAgents ??= application.then(({ ctx }) => {
      const { papers, reviews } = ensureShared(ctx)
      const manuscript = new PaperSidebarManuscript(papers.draftAgent)
      return new NativeAgentSidebarService(home, nativeAgents, () => Promise.resolve({ papers, reviews }), manuscript, process.env)
    })
    return sidebarAgents
  }
  const dragReads = new Map<number, AbortController>()
  const dragTasks = new Set<Promise<void>>()
  const control: {
    updateTasks?: ReturnType<typeof installDesktopUpdateTaskControl>
    quitInspection?: ReturnType<typeof installDesktopQuitInspection>
  } = {}
  const send = (message: object): Promise<void> => new Promise((resolve, reject) => {
    if (!process.connected || process.send === undefined) { resolve(); return }
    process.send(message, (error) => { if (error === null) resolve(); else reject(error) })
  })
  const stop = (): Promise<void> => stopping ??= (async () => {
    for (const abort of dragReads.values()) abort.abort()
    await Promise.allSettled(dragTasks)
    await Promise.all([agentWorkspaces?.registry.settle(), agentWorkspaces?.conversations.close()])
    await sidebarAgents?.then(service => service.agents.close()).catch(() => undefined)
    await nativeAgents?.close().catch(() => undefined)
    // Startup failure is reported by main; shutdown only owns a tree that booted.
    const running = await application.catch(() => undefined)
    await running?.shutdown.shutdown(0)
    await sessionTemp?.close()
    await send({ type: 'shutdown-complete' })
    if (process.connected) process.disconnect()
    // A handle a disposed plugin left open would otherwise keep the Host alive past the shell's graceful
    // deadline; a startup failure keeps its own diagnostic exit.
    if (running !== undefined) process.exit()
  })()
  process.on('message', (message: unknown) => {
    if (typeof message !== 'object' || message === null || !('type' in message)) return
    if (message.type === 'shutdown') { void stop(); return }
    if (message.type === 'paperpanel') {
      if ('op' in message && typeof message.op === 'string' && message.op.startsWith('nativeAgents.')) {
        if (!('requestId' in message) || !Number.isSafeInteger(message.requestId)) return
        const requestId = message.requestId
        const operation = message.op.slice('nativeAgents.'.length)
        const args = 'args' in message ? message.args : undefined
        const result = operation.startsWith('paper.')
          ? paperAgentService().catch(() => undefined).then(service => sidebarAgentOperation(
            stopping === undefined ? service : undefined, operation.slice('paper.'.length), args))
          : nativeAgentOperation(stopping === undefined ? nativeAgents : undefined, operation, args, agentWorkspaces)
        void result.then(value => send({ type: 'paperpanel', requestId, ok: true, value })).catch(() => undefined)
        return
      }
      void handlePaperPanelMessage(message, application.then(app => app.ctx), send).catch((error: unknown) => { console.error(error) })
      return
    }
    if (message.type === 'file-drag-cancel') {
      if ('requestId' in message && typeof message.requestId === 'number') dragReads.get(message.requestId)?.abort()
      return
    }
    if (message.type === 'file-drag-resource') {
      if (!('requestId' in message) || typeof message.requestId !== 'number' || !Number.isSafeInteger(message.requestId)
        || !('address' in message) || typeof message.address !== 'string') return
      const { requestId, address } = message
      const abort = new AbortController()
      dragReads.set(requestId, abort)
      const task = (async () => {
        try {
          if (stopping !== undefined) throw new Error('Host stopping')
          const { ctx } = await application
          const resource = await localDragResource(ctx, address, abort.signal)
          await send({ type: 'file-drag-resource', requestId, resource })
        } catch (error) {
          if (!abort.signal.aborted) console.error(error)
          await send({ type: 'file-drag-resource', requestId, resource: null, error: 'File drag resource unavailable' })
        } finally { dragReads.delete(requestId) }
      })().catch((error: unknown) => { console.error(error) })
      dragTasks.add(task)
      void task.finally(() => { dragTasks.delete(task) })
      return
    }
    if (message.type === 'quit-inspection') {
      if (!('requestId' in message) || !Number.isSafeInteger(message.requestId)) return
      const requestId = message.requestId
      void (async () => {
        try {
          if (stopping !== undefined || control.quitInspection === undefined) throw new Error('desktop quit: Host is unavailable')
          const inspection = await control.quitInspection()
          const paperActive = await sidebarAgents?.then(service => service.agents.active())
          await send({ type: 'quit-inspection', requestId, ...inspection,
            activeTasks: inspection.activeTasks || nativeAgents?.active() === true || paperActive === true })
        } catch (error) {
          // The shell treats an unknown state as interruptible work and asks before quitting.
          await send({ type: 'quit-inspection', requestId, activeTasks: true, scheduledTasks: false,
            error: error instanceof Error ? error.message : String(error) })
        }
      })().catch((error: unknown) => { console.error(error) })
      return
    }
    if (message.type !== 'update-tasks' || !('requestId' in message) || !Number.isSafeInteger(message.requestId)
      || !('action' in message) || !['inspect', 'lock', 'unlock'].includes(String(message.action))) return
    void (async () => {
      try {
        if (stopping !== undefined || control.updateTasks === undefined) throw new Error('desktop update: Host is unavailable')
        const active = await control.updateTasks(message.action as 'inspect' | 'lock' | 'unlock')
        await send({ type: 'update-tasks', requestId: message.requestId, active })
      } catch (error) {
        await send({ type: 'update-tasks', requestId: message.requestId, active: true,
          error: error instanceof Error ? error.message : String(error) })
      }
    })().catch((error: unknown) => { console.error(error) })
  })
  exitWhenOrphaned(stop)
  const { ctx } = await application
  if (stopping === undefined) {
    sessionTemp = installSessionTempContext(ctx, process.env.DSH_HOME ?? process.cwd())
    void sessionTemp.removeOrphans().catch((error: unknown) => { ctx.logger.warn('PaperStation scratch cleanup failed', error) })
  }
  if (stopping === undefined && agentWorkspaces !== undefined) {
    ctx.sessionController.useCodeAgentSessions(agentWorkspaces.conversations.codeAgentSessions())
  }
  // Test copies only: the guard tests' request log, first so it sees each body after every other listener.
  installRequestLog(ctx)
  installSeedHistory(ctx)
  // A reply with broken tool-call arguments is retried with a note saying what was broken (tool-args-retry.ts).
  installMalformedRetryNotes(ctx)
  // Placeholders an earlier version left in old sessions, expanded from the packs here (legacy-prompts.ts).
  await installLegacyPrompts(ctx).catch((error: unknown) => { console.error('paperpanel: legacy prompt expansion not installed', error) })
  // Model usage of every provider, counted on this machine only (usage.ts).
  installUsage(ctx)
  // Test copies only (never a release build): the owner-approved DeepSeek route.
  await installDevDeepSeek(ctx).catch(() => undefined)
  await registerPaperPanelPresets(ctx)
  if (stopping === undefined) {
    await agentWorkspaces?.registry.migrate().catch(() => { console.error('paperpanel: Agent workspace migration could not finish') })
    await agentWorkspaces?.conversations.reclaimOldModelDrafts().catch(() => {
      console.error('paperpanel: old Model draft cleanup could not finish')
    })
  }
  const catalogHome = process.env.DSH_HOME
  if (stopping === undefined && catalogHome) {
    ctx.sessionController.startDesktopModelCatalog(join(catalogHome, 'model-catalog-v1.json'))
  }
  installOperationDiagnostics(ctx, record => send({ type: 'plugin-operation', record }), 32, runId)
  control.updateTasks = installDesktopUpdateTaskControl(ctx)
  control.quitInspection = installDesktopQuitInspection(ctx)
  installPlatformSessionPublisher(ctx, (session) => {
    if (process.connected) process.send?.({ type: 'platform-session', session })
  })
  const url = ctx.connection.authenticatedUrl(`${ctx.webServer.protocol}//127.0.0.1:${String(ctx.webServer.port)}`)
  if (process.connected) process.send?.({ type: 'ready', url, injections: ctx.webServer.collectIndexInjections(ctx.connection.browserPeer) }, (error) => { if (error !== null) console.error(error) })
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    // The shell receives the complete inspected error here, not through stderr:
    // stderr bytes and this IPC message race, and the shell reports the first
    // failure it sees.
    const diagnostic = formatFatalDiagnostic(error)
    if (process.connected) process.send?.({ type: 'fatal', message, diagnostic }, (error) => { if (error !== null) console.error(error) })
    console.error(error)
    process.exitCode = 1
    if (process.connected) process.disconnect()
  })
}
