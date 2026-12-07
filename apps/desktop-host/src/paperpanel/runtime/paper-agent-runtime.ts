import { isAbsolute } from 'node:path'
import type { AgentHandle, AgentRuntime, AgentSpec, SubAgentResult } from '@paperpanel/core'
import { recordCliUsage } from '../usage.ts'
import { CliAgentRuntime, CliCatalogInspector, CliRunError, claudeCodeDriver, codexDriver, codeBuddyDriver, findCliExecutable, OwnedCliProcess, setWindowsCliLauncher } from '@paperpanel/cli-runtime'
import { spawnWindowsCli } from './windows-cli-launcher.ts'
import { nativeAgentSupervisorPath } from '../native-agents/launch.ts'

// The review service and conversation model picker share one CLI catalog per Host process.
const inspector = new CliCatalogInspector(() => new OwnedCliProcess(() => undefined, undefined, nativeAgentSupervisorPath()))

/** Discover the user's installed CLI programs without opening a review session. */
export function configuredCliRuntime(): CliAgentRuntime | undefined {
  if (process.platform !== 'darwin' && process.platform !== 'win32') return undefined
  if (process.platform === 'win32') setWindowsCliLauncher(spawnWindowsCli)
  const providers = [
    ['cli:claude-code', 'claude', process.env.PAPERPANEL_BUILD !== 'release' ? 'PAPERPANEL_CLAUDE_CODE_PATH' : undefined, claudeCodeDriver],
    ['cli:codex', 'codex', process.env.PAPERPANEL_BUILD !== 'release' ? 'PAPERPANEL_CODEX_PATH' : undefined, codexDriver],
    ['cli:codebuddy', 'codebuddy', process.env.PAPERPANEL_BUILD !== 'release' ? 'PAPERPANEL_CODEBUDDY_PATH' : undefined, codeBuddyDriver],
  ] as const
  const testOverrides = process.env.PAPERPANEL_BUILD !== 'release' && process.env.PAPERPANEL_RELEASE !== '1'
  const drivers = providers.flatMap(([provider, command, variable, create]) => {
    const override = testOverrides && variable !== undefined ? process.env[variable] : undefined
    if (process.env.PAPERPANEL_BUILD !== 'release' && testOverrides && process.env.PAPERPANEL_CLI_FIXTURE_MODE === '1') {
      return override !== undefined && isAbsolute(override) ? [create(override)] : []
    }
    return [{
      ...create(command),
      async inspect(refresh = false) {
        const executable = await findCliExecutable(command, override)
        return executable === undefined ? { status: 'not_installed' as const, models: [] } : inspector.inspect(provider, executable, refresh)
      },
      async open(launch: Parameters<ReturnType<typeof create>['open']>[0]) {
        const executable = await findCliExecutable(command, override)
        if (executable === undefined) throw new CliRunError('CLI_NOT_INSTALLED', '未找到本机 Agent。')
        return create(executable).open(launch)
      },
    }]
  })
  return drivers.length === 0 ? undefined : new CliAgentRuntime(drivers)
}

/**
 * Route a PaperStation model by provider while preserving the configured API default.
 * @param api - in-process BYOK runtime.
 * @param local - installed-CLI runtime, if enabled.
 * @returns runtime used by review and import.
 */
export function paperAgentRuntime(api: AgentRuntime, local: CliAgentRuntime | undefined): AgentRuntime {
  if (local === undefined) return api
  const route = (provider: string) => provider.startsWith('cli:') ? local : api
  function counted<T extends AgentSpec>(spec: T): T {
    if (!spec.model.provider.startsWith('cli:')) return spec
    return {
      ...spec,
      onEvent(event) {
        if (event.type === 'turn-usage') void recordCliUsage(spec.model.provider, event.usage).catch(() => undefined)
        spec.onEvent?.(event)
      },
    }
  }
  interface Parent {
    readonly handle: AgentHandle
    readonly runtime: AgentRuntime
    readonly controller: AbortController
    readonly children: Set<Promise<SubAgentResult>>
    anchor?: Promise<AgentHandle>
  }
  const parents = new WeakMap<AgentHandle, Parent>()
  return {
    reviewStepUnit: provider => route(provider).reviewStepUnit?.(provider) ?? 'reply',
    models: {
      async list() {
        const [byok, cli] = await Promise.all([api.models.list(), local.models.list()])
        return { ...byok, options: [...byok.options, ...cli.options] }
      },
      info: (provider, model) => route(provider).models.info(provider, model),
      localStatus: async (refresh, provider) => local.models.localStatus?.(refresh, provider) ?? [],
    },
    async startAgent(spec) {
      const runtime = route(spec.model.provider)
      const handle = await runtime.startAgent(counted(spec))
      const parent: Parent = { handle, runtime, controller: new AbortController(), children: new Set() }
      let disposal: Promise<void> | undefined
      const routed: AgentHandle = {
        sessionId: handle.sessionId,
        say(text, summary) { if (!parent.controller.signal.aborted) handle.say(text, summary) },
        cancel() {
          parent.controller.abort()
          handle.cancel()
        },
        dispose() {
          return disposal ??= (async () => {
            parent.controller.abort()
            await Promise.allSettled(parent.children)
            try {
              await (await parent.anchor?.catch(() => undefined))?.dispose()
            } finally {
              await handle.dispose()
            }
          })()
        },
      }
      parents.set(routed, parent)
      return routed
    },
    async runSubAgent(spec) {
      const parent = parents.get(spec.parent)
      if (parent === undefined) throw new CliRunError('CLI_PARENT', '找不到该审稿人的运行。')
      const signal = AbortSignal.any([parent.controller.signal, spec.signal])
      if (signal.aborted) return { error: false }
      const runtime = route(spec.model.provider)
      const task = (async () => {
        let handle = parent.handle
        if (runtime === api && parent.runtime !== api) {
          // Dsh needs a live parent for spawned reviewers. The anchor never receives a prompt.
          parent.anchor ??= api.startAgent({
            sessionId: handle.sessionId + '-anchor', cwd: spec.cwd, model: spec.model, messageKind: spec.messageKind,
            systemPrompt: () => '', tools: [], beforeStep: () => ({ kind: 'refuse' }),
          })
          handle = await parent.anchor
        }
        if (signal.aborted) return { error: false }
        const routed = counted({ ...spec, parent: handle, signal })
        return runtime === local ? local.runSubAgent(routed, parent.runtime !== local) : api.runSubAgent(routed)
      })()
      parent.children.add(task)
      try { return await task } finally { parent.children.delete(task) }
    },
  }
}
