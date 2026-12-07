/** ACP v1 client used by CodeBuddy and the Claude Code adapter. */
import { describeSessionTemp } from '../session-temp.ts'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { platform, tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { setImmediate as nextTick } from 'node:timers/promises'
import { promisify } from 'node:util'
import {
  client, methods, ndJsonStream, PROTOCOL_VERSION, RequestError, type AgentCapabilities, type ClientConnection,
  type ContentBlock, type InitializeResponse, type McpServer, type SessionConfigOption, type SessionModeState, type SessionUpdate,
  type ToolCallContent,
} from '@agentclientprotocol/sdk'
import { client as optionsClient, methods as optionsMethods } from '@agentclientprotocol/sdk/unstable'
import type {
  NativeAgentAuthMode, NativeAgentCapabilities, NativeAgentConfigOption, NativeAgentPermissionOption, NativeAgentProviderStatus,
  NativeAgentStopReason, NativeAgentToolContent,
} from '@paperpanel/schemas/native-agents'
import { acpAnswer, acpConfiguration, acpForm } from './acp-options.ts'
import type { NativeLogin } from './auth.ts'
import { fields } from './codex-wire.ts'
import { NativeAgentFailure } from './failure.ts'
import type { ReplayTurn } from './history.ts'
import { launchNativeAgent, type NativeAgentLaunch } from './launch.ts'
import type { DriverEvent, NativeAgentConnection, NativePaperConnection, NativeAgentDriver, NativeAgentTurnInput } from './service.ts'

/** Translate known Claude ACP plan choices at the transport boundary. */
function claudePlanAction(id: string, kind: NativeAgentPermissionOption['kind']): NativeAgentPermissionOption['planAction'] {
  if (id === 'plan' || kind === 'reject_once' || kind === 'reject_always') return 'keepPlanning'
  switch (id) {
    case 'exit-plan-default':
    case 'exit-plan-manual':
      return 'startAsk'
    case 'exit-plan-acceptEdits':
      return 'startAutoAcceptEdits'
    case 'exit-plan-auto':
      return 'startAutoMode'
    default:
      return undefined
  }
}

const SETUP_MS = 8_000
const CODEBUDDY_APPROVAL_MS = 5 * 60_000
const MAX_REPLAY_BYTES = 1024 * 1024
const runFile = promisify(execFile)

type AcpProvider = 'claude-code' | 'codebuddy'
type ResolveLaunch = (mode?: NativeAgentAuthMode) => Promise<NativeAgentLaunch | undefined>
type NativeAuth = 'ready' | 'authRequired'
const AUTH_REQUIRED = RequestError.authRequired().code

function requiresAuth(error: unknown): boolean {
  return error instanceof RequestError && error.code === AUTH_REQUIRED
}

function capabilities(value: AgentCapabilities | null | undefined): NativeAgentCapabilities {
  return {
    images: value?.promptCapabilities?.image === true,
    historyLoad: value?.loadSession === true || value?.sessionCapabilities?.resume != null,
    historyList: value?.sessionCapabilities?.list != null,
  }
}

function text(value: string, limit = 16_384): string {
  return value.slice(0, limit)
}

function toolContent(content: ToolCallContent): NativeAgentToolContent {
  switch (content.type) {
    case 'diff':
      return {
        type: 'diff', path: text(content.path, 4096), newText: text(content.newText),
        ...(content.oldText == null ? {} : { oldText: text(content.oldText) }),
      }
    case 'content':
      return content.content.type === 'text' ? { type: 'text', text: text(content.content.text) } : { type: 'unavailable' }
    default:
      return { type: 'unavailable' }
  }
}

function normalize(update: SessionUpdate, fallbackMessage: string): DriverEvent | undefined {
  switch (update.sessionUpdate) {
    case 'agent_message_chunk':
    case 'user_message_chunk':
    case 'agent_thought_chunk': {
      if (update.content.type !== 'text' || typeof update.content.text !== 'string') return undefined
      const role = update.sessionUpdate === 'agent_thought_chunk' ? 'thought' : update.sessionUpdate === 'user_message_chunk' ? 'user' : 'assistant'
      const messageId = update.messageId ?? fallbackMessage
      return { type: 'message.delta', role, messageId, blockId: messageId + ':' + role, text: text(update.content.text) }
    }
    case 'tool_call':
    case 'tool_call_update':
      return {
        type: 'tool.upsert', toolId: update.toolCallId,
        ...(update.title == null ? {} : { title: text(update.title, 256) }),
        ...(update.kind == null ? {} : { kind: update.kind === 'switch_mode' ? 'other' : update.kind }),
        ...(update.status == null ? {} : { status: update.status === 'in_progress' ? 'inProgress' : update.status }),
        ...(update.locations == null ? {} : { locations: update.locations.slice(0, 32).map(item => ({
          path: text(item.path, 4096), ...(item.line == null ? {} : { line: item.line }),
        })) }),
        ...(update.content == null ? {} : { content: update.content.slice(0, 8).map(toolContent) }),
      }
    case 'plan': {
      return {
        type: 'plan.changed', planId: 'acp-plan',
        entries: update.entries.slice(0, 100).map((item, index) => ({
          id: String(index), text: text(item.content, 1024),
          status: item.status === 'in_progress' ? 'inProgress' : item.status, priority: item.priority,
        })),
      }
    }
    case 'available_commands_update':
      return { type: 'commands.changed', commands: update.availableCommands.slice(0, 120).map(command => ({
        name: text(command.name, 128), description: text(command.description, 512),
        ...(command.input?.hint == null ? {} : { argumentHint: text(command.input.hint, 512) }),
      })) }
    case 'usage_update':
      return { type: 'usage.updated', scope: 'context', used: update.used, limit: update.size,
        ...(update.cost == null ? {} : { cost: update.cost.amount, currency: update.cost.currency }) }
    case 'session_info_update':
      return update.title == null ? undefined : { type: 'session.changed', title: text(update.title, 240) }
    default: return undefined
  }
}

function term(reason: string): NativeAgentStopReason {
  switch (reason) {
    case 'end_turn': return 'completed'
    case 'cancelled': return 'stopped'
    case 'refusal': return 'refused'
    case 'max_tokens':
    case 'max_turn_requests': return 'limitReached'
    default: return 'unknown'
  }
}

function claudeTerminalLogin(executable: string, fixture: boolean): NativeLogin {
  const attempt = Promise.withResolvers<boolean>()
  const finish = (ready: boolean): void => {
    clearTimeout(timeout)
    attempt.resolve(ready)
  }
  const timeout = setTimeout(() => { finish(fixture) }, fixture ? 2_500 : 5 * 60_000)
  timeout.unref()
  let opened = false
  return {
    ...(fixture ? {} : { target: { kind: 'terminal' as const, executable } }),
    done: attempt.promise,
    cancel: () => { finish(false); return Promise.resolve() },
    ...(fixture || process.platform !== 'win32' ? {} : {
      openWindowsConsole: async () => {
        if (opened) throw new NativeAgentFailure('BUSY')
        opened = true
        const { loadWin32ProcessBindings, spawnCurrentTokenConsole } = await import('@deepseek-ai/dsh-win32-process')
        const env = Object.fromEntries(Object.entries(process.env).flatMap(([name, value]) =>
          typeof value === 'string' && !/^(?:PAPERPANEL_|DSH_|RAFT_|SLOCK_|ELECTRON_|NODE_OPTIONS$|NODE_PATH$)/iu.test(name) ? [[name, value]] : []))
        spawnCurrentTokenConsole(loadWin32ProcessBindings(), {
          command: executable, applicationName: executable, args: ['auth', 'login'],
          cwd: process.env.USERPROFILE ?? process.cwd(), env,
        })
      },
    }),
  }
}

async function inspectClaude(executable: string | undefined): Promise<Pick<NativeAgentProviderStatus, 'state' | 'version'>> {
  if (executable === undefined) return { state: 'notInstalled' }
  const cwd = await mkdtemp(join(tmpdir(), 'paperstation-claude-probe-'))
  try {
    const options = { cwd, timeout: 3_000, maxBuffer: 32 * 1024, windowsHide: true } as const
    const info = await runFile(executable, ['--version'], options).catch(() => undefined)
    const version = /\b\d+\.\d+\.\d+\b/u.exec(info?.stdout ?? '')?.[0]
    // Some Claude versions use a nonzero exit code when authentication is absent.
    const status = await runFile(executable, ['auth', 'status', '--json'], options).then(
      result => result.stdout,
      (error: unknown) => typeof fields(error).stdout === 'string' ? fields(error).stdout : '',
    )
    let state: NativeAgentProviderStatus['state'] = 'authUnknown'
    if (typeof status === 'string' && status !== '') {
      try {
        const loggedIn = fields(JSON.parse(status)).loggedIn
        if (typeof loggedIn === 'boolean') state = loggedIn ? 'ready' : 'authRequired'
      } catch (_error) { /* Older versions do not return JSON here. */ }
    }
    return { state, ...(version === undefined ? {} : { version }) }
  } finally { await rm(cwd, { recursive: true, force: true }) }
}

async function loginAcp(
  spec: NativeAgentLaunch, method: string | undefined, signal: AbortSignal,
): Promise<{
  readonly info: InitializeResponse
  readonly login?: NativeLogin
}> {
  signal.throwIfAborted()
  const cwd = await mkdtemp(join(tmpdir(), 'paperstation-acp-probe-'))
  const process = launchNativeAgent(spec, cwd)
  const connection = client().connect(ndJsonStream(
    Writable.toWeb(process.child.stdin) as WritableStream<Uint8Array>,
    Readable.toWeb(process.child.stdout) as ReadableStream<Uint8Array>,
  ))
  process.child.once('error', () => { connection.close(new NativeAgentFailure('PROCESS_EXIT', true)) })
  let closing: Promise<void> | undefined
  const close = (): Promise<void> => {
    closing ??= (async () => {
      connection.close()
      try { await process.close() } finally { await rm(cwd, { recursive: true, force: true }) }
    })()
    return closing
  }
  try {
    const setup = AbortSignal.any([signal, AbortSignal.timeout(SETUP_MS)])
    const info = await connection.agent.request(methods.agent.initialize, {
      protocolVersion: PROTOCOL_VERSION,
    }, { cancellationSignal: setup, stopWaitingOnCancel: true })
    if (info.protocolVersion !== PROTOCOL_VERSION) throw new NativeAgentFailure('INCOMPATIBLE')
    if (method === undefined) {
      await close()
      return { info }
    }
    if (!info.authMethods?.some(item => item.id === method && !('type' in item))) {
      throw new NativeAgentFailure('UNSUPPORTED')
    }
    const login = AbortSignal.any([signal, AbortSignal.timeout(5 * 60_000)])
    const done = connection.agent.request(methods.agent.authenticate, { methodId: method }, {
      cancellationSignal: login, stopWaitingOnCancel: true,
    }).then(() => true, () => false).finally(close)
    return { info, login: { done, cancel: close } }
  } catch (error) {
    await close()
    throw error
  }
}

async function previewClaude(spec: NativeAgentLaunch, cwd: string, signal: AbortSignal): Promise<NativeAgentConfigOption[]> {
  const process = launchNativeAgent(spec, cwd)
  const connection = optionsClient().connect(ndJsonStream(
    Writable.toWeb(process.child.stdin) as WritableStream<Uint8Array>,
    Readable.toWeb(process.child.stdout) as ReadableStream<Uint8Array>,
  ))
  process.child.once('error', () => { connection.close(new NativeAgentFailure('PROCESS_EXIT', true)) })
  const setup = AbortSignal.any([signal, AbortSignal.timeout(SETUP_MS)])
  const request = { cancellationSignal: setup, stopWaitingOnCancel: true }
  try {
    const init = await connection.agent.request(optionsMethods.agent.initialize, { protocolVersion: PROTOCOL_VERSION }, request)
    if (init.protocolVersion !== PROTOCOL_VERSION) throw new NativeAgentFailure('INCOMPATIBLE')
    if (init.agentCapabilities?.sessionCapabilities?.options == null) throw new NativeAgentFailure('UNSUPPORTED')
    const preview = await connection.agent.request(optionsMethods.agent.session.options, { cwd }, request)
    return acpConfiguration('claude-code', preview.configOptions, preview.modes)
  } finally {
    connection.close()
    await process.close()
  }
}

/**
 * Create a native ACP v1 driver for one vendor.
 * @param providerId Provider whose installed command opens ACP.
 * @param find Resolve the program and arguments for a fresh process.
 * @param fixture Whether the command is the isolated test program.
 * @returns The provider's probe and session connection.
 */
export function createAcpDriver(providerId: AcpProvider, find: ResolveLaunch, fixture = false): NativeAgentDriver {
  let codeBuddyAuth: NativeAuth | undefined
  return {
    ...(providerId === 'codebuddy' ? { nativeAuthState: () => codeBuddyAuth } : {}),
    async status(mode): Promise<NativeAgentProviderStatus> {
      const launch = await find()
      const details = { providerId, name: providerId === 'codebuddy' ? 'CodeBuddy' : 'Claude Code', capabilities: {} }
      const key = { id: 'apiKey', label: 'API Key', kind: 'apiKey' } as const
      if (launch === undefined) return { ...details, state: 'notInstalled', authMethods: [] }
      if (providerId === 'claude-code') {
        const authMethods = [{ id: 'claude-login', label: 'Claude Code', kind: 'terminal' } as const, key]
        if (fixture || mode === 'apiKey') return { ...details, state: fixture ? 'ready' : 'authUnknown', authMethods }
        return { ...details, ...await inspectClaude(launch.environment?.CLAUDE_CODE_EXECUTABLE), authMethods }
      }
      if (mode === 'apiKey') return { ...details, state: 'authUnknown', authMethods: [key] }
      const result = await loginAcp(launch, undefined, AbortSignal.timeout(SETUP_MS)).catch((error: unknown) => {
        if (requiresAuth(error)) codeBuddyAuth = 'authRequired'
        return undefined
      })
      const info = result?.info
      const authMethods = (info?.authMethods ?? [])
        .filter(method => !('type' in method))
        .map(method => ({ id: method.id, label: method.name, kind: 'browser' as const }))
      const version = info?.agentInfo?.version
      return {
        ...details, state: fixture ? 'ready' : 'authUnknown', authMethods: [...authMethods, key], capabilities: capabilities(info?.agentCapabilities),
        ...(version === undefined ? {} : { version }),
      }
    },
    async beginLogin(method, signal) {
      const spec = await find()
      if (spec === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
      if (providerId === 'codebuddy') {
        const { login } = await loginAcp(spec, method, signal)
        if (login === undefined) throw new NativeAgentFailure('UNSUPPORTED')
        return { ...login, done: login.done.then((ready) => {
          if (ready && !signal.aborted) codeBuddyAuth = 'ready'
          return ready
        }) }
      }
      const executable = spec.environment?.CLAUDE_CODE_EXECUTABLE
      if (method !== 'claude-login' || executable === undefined) throw new NativeAgentFailure('UNSUPPORTED')
      // The CLI itself owns the Terminal's login session. A probe after return reads its current status.
      return claudeTerminalLogin(executable, fixture)
    },
    async connect(conversation, resumeId, signal, paper, sessionTempDirectory) {
      const spec = await find(conversation.authMode)
      signal.throwIfAborted()
      if (spec === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
      const launch = providerId === 'codebuddy' ? {
        ...spec, environment: { ...spec.environment, CODEBUDDY_ENABLE_ASK_USER_FOR_STRUCTURED_INPUT: '1' },
      } : spec
      const reportAuth = providerId === 'codebuddy' && conversation.authMode === 'native' ? (state: NativeAuth) => {
        codeBuddyAuth = state
      } : undefined
      return connectAcp(launch, conversation.project.cwd, resumeId, signal, providerId, undefined, paper, sessionTempDirectory, reportAuth)
    },
    async previewConfig(conversation, signal) {
      const spec = await find(conversation.authMode)
      signal.throwIfAborted()
      if (spec === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
      const cwd = conversation.project.cwd
      if (providerId === 'claude-code') return previewClaude(spec, cwd, signal)
      // CodeBuddy's ACP v1 has no session/options. Its CLI can keep the preview session in process memory.
      const temporary = { ...spec, args: [...spec.args, '--no-session-persistence'] }
      const preview = await connectAcp(temporary, cwd, undefined, signal, providerId)
      try { return preview.configuration?.() ?? [] } finally { await preview.close() }
    },
    async listHistory(scope, cursor, signal) {
      const spec = await find(scope.authMode)
      signal.throwIfAborted()
      if (spec === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
      const process = launchNativeAgent(spec, scope.project.cwd)
      const connection = client().connect(ndJsonStream(
        Writable.toWeb(process.child.stdin) as WritableStream<Uint8Array>,
        Readable.toWeb(process.child.stdout) as ReadableStream<Uint8Array>,
      ))
      process.child.once('error', () => { connection.close(new NativeAgentFailure('PROCESS_EXIT', true)) })
      const setup = AbortSignal.any([signal, AbortSignal.timeout(SETUP_MS)])
      const request = { cancellationSignal: setup, stopWaitingOnCancel: true }
      try {
        const initialized = await connection.agent.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION }, request)
        if (initialized.protocolVersion !== PROTOCOL_VERSION) throw new NativeAgentFailure('INCOMPATIBLE')
        if (initialized.agentCapabilities?.sessionCapabilities?.list == null) return { entries: [], nextCursor: null, available: false }
        const page = await connection.agent.request(methods.agent.session.list, {
          cwd: scope.project.cwd, ...(cursor === undefined ? {} : { cursor }),
        }, request)
        const entries = page.sessions.slice(0, 100).flatMap((session) => {
          if (session.sessionId === '' || session.sessionId.length > 512) return []
          return [{
            id: session.sessionId, cwd: session.cwd, title: session.title?.slice(0, 120) ?? '',
            updatedAt: Date.parse(session.updatedAt ?? '') || 0, origin: 'unknown' as const,
          }]
        })
        return { entries, nextCursor: page.nextCursor ?? null, available: true }
      } finally {
        connection.close()
        await process.close()
      }
    },
    async verifyHistory(scope, nativeId, signal) {
      const spec = await find(scope.authMode)
      signal.throwIfAborted()
      if (spec === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
      const connection = await connectAcp(spec, scope.project.cwd, nativeId, signal, providerId,
        undefined, undefined, undefined, undefined, 'verify')
      await connection.close()
    },
    async readHistory(scope, nativeId, signal) {
      const spec = await find(scope.authMode)
      signal.throwIfAborted()
      if (spec === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
      const replay: ReplayTurn[] = []
      const connection = await connectAcp(spec, scope.project.cwd, nativeId, signal, providerId, replay)
      await connection.close()
      return replay
    },
  }
}

async function connectAcp(
  spec: NativeAgentLaunch, cwd: string, resumeId: string | undefined, signal: AbortSignal,
  provider: AcpProvider, replay?: ReplayTurn[], paper?: NativePaperConnection, sessionTempDirectory?: string,
  reportAuth?: (state: NativeAuth) => void, purpose: 'run' | 'verify' = 'run',
): Promise<NativeAgentConnection> {
  const claude = provider === 'claude-code'
  // CodeBuddy ends the turn after a selected refusal. Claude can continue.
  const denyAction = claude ? 'denyAndContinue' : 'denyAndStop'
  const tempDirectory = paper?.tempDirectory ?? sessionTempDirectory
  // Claude's Bash runner uses its own temp root instead of TMPDIR on macOS.
  const launch = claude && paper !== undefined && platform() === 'darwin'
    ? { ...spec, environment: { ...spec.environment, CLAUDE_CODE_TMPDIR: paper.tempDirectory } }
    : spec
  const process = launchNativeAgent(launch, cwd, paper)
  let ownedSession: string | undefined
  let active: NativeAgentTurnInput | undefined
  let promptSequence = 0
  let transport: ClientConnection | undefined
  let closed: Promise<void> | undefined
  const close = (): Promise<void> => {
    transport?.close()
    closed ??= process.close()
    return closed
  }
  const setup = AbortSignal.any([signal, AbortSignal.timeout(SETUP_MS)])
  const requestOptions = { cancellationSignal: setup, stopWaitingOnCancel: true }
  let replayEvents: DriverEvent[] | undefined
  let replayRole: string | undefined
  let replayBytes = 0
  let recording = replay !== undefined
  let options: NativeAgentConfigOption[] = []
  let legacy = false
  const beforePrompt: { sessionId: string; update: SessionUpdate }[] = []
  const updateOptions = (settings?: SessionConfigOption[] | null, modes?: SessionModeState | null): void => {
    legacy = settings == null && modes != null
    options = acpConfiguration(provider, settings, modes)
  }
  function applyConfig(update: SessionUpdate): boolean {
    if (update.sessionUpdate === 'config_option_update') {
      updateOptions(update.configOptions)
      return true
    }
    if (update.sessionUpdate === 'current_mode_update') {
      options = options.map(option => option.category === 'mode' ? { ...option, currentValue: update.currentModeId } : option)
      return true
    }
    return false
  }
  function applyUpdate(update: SessionUpdate, input: NativeAgentTurnInput): void {
    if (applyConfig(update)) {
      input.emit({ type: 'config.changed', options })
      return
    }
    const normalized = normalize(update, String(promptSequence))
    if (normalized === undefined || (normalized.type === 'message.delta' && normalized.role === 'user')) return
    if (update.sessionUpdate === 'usage_update' && (update.cost?.amount ?? 0) > 0) reportAuth?.('ready')
    if (claude && update.sessionUpdate === 'usage_update' && normalized.type === 'usage.updated') {
      const model = update._meta?.['_claude/model']
      if (typeof model === 'string' && /^[A-Za-z0-9_.:+/\[\]-]{1,160}$/u.test(model)) {
        input.emit({ ...normalized, actualModel: model })
        return
      }
    }
    input.emit(normalized)
  }
  try {
    const connection = client()
      .onNotification(methods.client.session.update, ({ params }) => {
        if (recording && replay !== undefined && params.sessionId === resumeId
          && replay.length < 100 && replayBytes < MAX_REPLAY_BYTES) {
          const update = params.update
          const event = normalize(update, 'replay-' + String(replay.length + 1))
          if (event === undefined || (event.type !== 'message.delta' && event.type !== 'message.final' && event.type !== 'tool.upsert')) return
          const role = event.type === 'tool.upsert' ? 'tool' : event.role
          if (replayEvents === undefined || (role === 'user' && replayRole !== 'user')) {
            replayEvents = []
            replay.push({ key: 'replay-' + String(replay.length + 1), events: replayEvents, reason: 'unknown' })
          }
          replayRole = role
          replayBytes += Buffer.byteLength(JSON.stringify(event))
          if (replayBytes <= MAX_REPLAY_BYTES) replayEvents.push(event)
          return
        }
        if (active !== undefined && params.sessionId === ownedSession) {
          applyUpdate(params.update, active)
          return
        }
        if (ownedSession !== undefined && params.sessionId === ownedSession && applyConfig(params.update)) return
        if (beforePrompt.length < 32 && (ownedSession === undefined || params.sessionId === ownedSession)
          && ['config_option_update', 'current_mode_update', 'available_commands_update', 'session_info_update']
            .includes(params.update.sessionUpdate)) beforePrompt.push(params)
      })
      .onRequest(methods.client.elicitation.create, async ({ params }) => {
        if (replay !== undefined || active?.input === undefined || !('sessionId' in params) || params.sessionId !== ownedSession
          || params.mode !== 'form' || !('requestedSchema' in params)) return { action: 'cancel' as const }
        const form = acpForm(params.requestedSchema, claude)
        if (form === undefined) return { action: 'cancel' as const }
        const answer = await active.input({
          message: text(params.message, 4096), fields: form.fields,
          ...('toolCallId' in params && typeof params.toolCallId === 'string' ? { toolId: params.toolCallId } : {}),
        })
        return answer === undefined ? { action: 'cancel' as const } : { action: 'accept' as const, content: acpAnswer(answer, form) }
      })
      .onRequest(methods.client.session.requestPermission, async ({ params }) => {
        if (params.sessionId !== ownedSession || active === undefined) return { outcome: { outcome: 'cancelled' } }
        const { toolCall } = params
        const before = normalize({ sessionUpdate: 'tool_call_update', ...toolCall }, 'permission')
        if (before !== undefined) active.emit(before)
        const plan = claude && params.options.some(option => option.optionId.startsWith('exit-plan-'))
        const rawPlan = fields(toolCall.rawInput).plan
        const options = params.options.slice(0, 20).filter(option => claude || option.kind.endsWith('_once'))
        if (options.length === 0) return { outcome: { outcome: 'cancelled' } }
        const choice = await active.permission({
          toolId: toolCall.toolCallId,
          title: toolCall.title ?? toolCall.toolCallId,
          ...(plan ? { planText: typeof rawPlan === 'string' ? text(rawPlan, 64 * 1024) : '' } : {}),
          options: options.map((option): NativeAgentPermissionOption => {
            const scope = option.kind.endsWith('_once') ? 'once' : plan ? 'session'
              : claude && option.optionId.startsWith('allow-') ? 'persistent' : undefined
            // ACP distinguishes selecting a refusal from cancelling the pending request.
            // Durable options can change CLI settings. Keep them out of the tool approval card.
            const action = plan ? undefined : option.kind === 'allow_once' ? 'allowOnce'
              : option.kind === 'reject_once' ? denyAction : undefined
            const planAction = plan ? claudePlanAction(option.optionId, option.kind) : undefined
            const dangerous = claude && ['exit-plan-bypass', 'exit-plan-clear-bypass'].includes(option.optionId)
            return {
              id: option.optionId, kind: option.kind, label: text(option.name, 512),
              ...(scope === undefined ? {} : { scope }), ...(dangerous ? { dangerous: true } : {}),
              ...(action === undefined ? {} : { action }),
              ...(planAction === undefined ? {} : { planAction }),
            }
          }),
        }, claude ? undefined : CODEBUDDY_APPROVAL_MS)
        return choice === undefined ? { outcome: { outcome: 'cancelled' } } : { outcome: { outcome: 'selected', optionId: choice } }
      })
      .connect(ndJsonStream(
        Writable.toWeb(process.child.stdin) as WritableStream<Uint8Array>,
        Readable.toWeb(process.child.stdout) as ReadableStream<Uint8Array>,
      ))
    transport = connection
    process.child.once('error', () => { connection.close(new NativeAgentFailure('PROCESS_EXIT', true)) })
    const init: InitializeResponse = await connection.agent.request(methods.agent.initialize, {
      protocolVersion: PROTOCOL_VERSION,
      clientInfo: { name: 'paperstation', version: '1' },
      clientCapabilities: replay === undefined ? { elicitation: { form: {} } } : {},
    }, requestOptions)
    setup.throwIfAborted()
    if (init.protocolVersion !== PROTOCOL_VERSION) throw new NativeAgentFailure('INCOMPATIBLE')
    const features = capabilities(init.agentCapabilities)
    const mcpServers: McpServer[] = paper === undefined ? [] : [{ name: 'pp_paper', type: 'http', url: paper.mcp.url,
      headers: [{ name: 'Authorization', value: paper.mcp.authorization }] }]
    if (resumeId === undefined) {
      const created = await connection.agent.request(methods.agent.session.new, { cwd, mcpServers }, requestOptions)
      if (typeof created.sessionId !== 'string' || created.sessionId === '') throw new NativeAgentFailure('PROTOCOL')
      ownedSession = created.sessionId
      updateOptions(created.configOptions, created.modes)
    } else {
      if (features.historyLoad !== true) throw new NativeAgentFailure('SESSION_UNAVAILABLE')
      const loadReplay = replay !== undefined && init.agentCapabilities?.loadSession === true
      const canResume = init.agentCapabilities?.sessionCapabilities?.resume != null
      // A load-only ACP server sends the full replay. The checked sidecar opens the display,
      // and the next explicit send validates the native session before prompting.
      if (purpose === 'run' || canResume) {
        const resume = !loadReplay && canResume ? methods.agent.session.resume : methods.agent.session.load
        const restored = await connection.agent.request(resume, { sessionId: resumeId, cwd, mcpServers }, requestOptions)
        // oxlint-disable-next-line typescript/no-unnecessary-condition -- ACP session/resume can pass a null wire result through the SDK.
        updateOptions(restored?.configOptions, restored?.modes)
        if (loadReplay) await nextTick()
      }
      recording = false
      ownedSession = resumeId
    }
    setup.throwIfAborted()
    const sessionId = ownedSession
    // Settings delivered by session/new or load belong to setup. They cannot overwrite a later set-config acknowledgement.
    const startup = beforePrompt.splice(0).filter(item => item.sessionId === sessionId && !applyConfig(item.update))
    beforePrompt.push(...startup)
    return {
      id: sessionId, capabilities: { ...features, configuration: options.length > 0, form: true },
      ...(spec.apiKey === undefined ? {} : { privateKey: spec.apiKey }),
      configuration: () => options,
      async configure(key, value, signal) {
        const cancellationSignal = AbortSignal.any([signal, AbortSignal.timeout(SETUP_MS)])
        const request = { cancellationSignal, stopWaitingOnCancel: true }
        if (legacy && key === 'mode' && typeof value === 'string') {
          await connection.agent.request(methods.agent.session.setMode, { sessionId, modeId: value }, request)
          options = options.map(option => option.key === key ? { ...option, currentValue: value } : option)
        } else {
          const result = await connection.agent.request(methods.agent.session.setConfigOption, {
            sessionId, configId: key, ...(typeof value === 'boolean' ? { type: 'boolean' as const, value } : { value }),
          }, request)
          updateOptions(result.configOptions)
        }
        return options
      },
      async prompt(input) {
        active = input
        promptSequence++
        try {
          for (const queued of beforePrompt.splice(0)) {
            if (queued.sessionId === sessionId) applyUpdate(queued.update, input)
          }
          const prompt: ContentBlock[] = []
          if (tempDirectory !== undefined) prompt.push({ type: 'text', text: describeSessionTemp(tempDirectory, paper !== undefined) })
          prompt.push({ type: 'text', text: input.text })
          for (const image of input.images ?? []) {
            prompt.push({ type: 'image', mimeType: image.mediaType, data: Buffer.from(image.data).toString('base64') })
          }
          const response = await connection.agent.request(methods.agent.session.prompt, { sessionId, prompt })
          return term(response.stopReason)
        } catch (error) {
          if (!requiresAuth(error)) throw error
          reportAuth?.('authRequired')
          throw new NativeAgentFailure('AUTH_REQUIRED')
        } finally { active = undefined }
      },
      cancel: () => connection.agent.notify(methods.agent.session.cancel, { sessionId }),
      close,
    }
  } catch (error) {
    await close()
    if (error instanceof NativeAgentFailure) throw error
    if (signal.aborted) throw error
    if (requiresAuth(error)) {
      reportAuth?.('authRequired')
      throw new NativeAgentFailure('AUTH_REQUIRED')
    }
    if (setup.aborted) throw new NativeAgentFailure('TIMEOUT', true)
    throw new NativeAgentFailure('PROTOCOL', true)
  }
}
