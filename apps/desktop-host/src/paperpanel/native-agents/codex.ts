/** Persistent Codex app-server driver for the native Agent conversation pane. */
import { describeSessionTemp } from '../session-temp.ts'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readCodexVersion } from '@paperpanel/cli-runtime'
import type {
  NativeAgentAuthMode, NativeAgentInputField, NativeAgentPermissionOption, NativeAgentProviderStatus, NativeAgentStopReason,
} from '@paperpanel/schemas/native-agents'
import type { NativeLogin } from './auth.ts'
import { CodexSettings } from './codex-options.ts'
import { CodexWire, fields } from './codex-wire.ts'
import { NativeAgentFailure } from './failure.ts'
import type { ReplayTurn } from './history.ts'
import { launchNativeAgent, type NativeAgentLaunch } from './launch.ts'
import type { DriverEvent, NativeAgentConnection, NativePaperConnection, NativeAgentDriver, NativeAgentTurnInput } from './service.ts'

type Fields = Record<string, unknown>
type RpcId = string | number
type Running = {
  readonly input: NativeAgentTurnInput
  readonly finished: PromiseWithResolvers<NativeAgentStopReason>
  readonly offsets: Map<string, number>
  id?: string
  cancelled: boolean
  interruptSent: boolean
}

const HANDSHAKE_MS = 8_000
const TURN_START_MS = 20_000
const FORM_CONFIG = { 'features.default_mode_request_user_input': true }

function str(value: unknown, limit = 16_384): string | undefined {
  return typeof value === 'string' ? value.slice(0, limit) : undefined
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function status(value: unknown, completed: boolean): 'inProgress' | 'completed' | 'failed' | 'cancelled' {
  switch (value) {
    case 'failed': return 'failed'
    case 'declined':
    case 'cancelled': return 'cancelled'
    default: return completed ? 'completed' : 'inProgress'
  }
}

function toolEvent(item: Fields, completed: boolean): DriverEvent | undefined {
  const toolId = str(item.id, 512)
  if (toolId === undefined) return undefined
  const durationMs = number(item.durationMs)
  const lifetime = { type: 'tool.upsert' as const, toolId, status: status(item.status, completed),
    ...(durationMs === undefined ? {} : { durationMs }) }
  switch (item.type) {
    case 'commandExecution': {
      const stdout = str(item.aggregatedOutput)
      const exitCode = number(item.exitCode)
      const command = str(item.command, 4096)
      return { ...lifetime, kind: 'execute', title: 'Command',
        ...(command === undefined ? {} : { command }),
        ...(exitCode === undefined ? {} : { exitCode }),
        ...(stdout === undefined ? {} : { content: [{ type: 'terminalExcerpt', text: stdout,
          ...(typeof item.aggregatedOutput === 'string' && item.aggregatedOutput.length > stdout.length ? { truncated: true } : {}) }] }) }
    }
    case 'fileChange': {
      const content = Array.isArray(item.changes) ? item.changes.slice(0, 8).flatMap((change: unknown) => {
        const data = fields(change)
        const path = str(data.path, 4096)
        return path === undefined ? [] : [{ type: 'diff' as const, path, patch: str(data.diff) ?? '' }]
      }) : undefined
      return { ...lifetime, kind: 'edit', title: 'File change', ...(content === undefined ? {} : { content }) }
    }
    case 'mcpToolCall':
    case 'dynamicToolCall':
      return { ...lifetime, kind: 'other', title: str(item.tool, 256) ?? 'Tool' }
    case 'agentMessage': {
      const text = str(item.text, 200_000)
      return !completed || text === undefined ? undefined :
        { type: 'message.final', role: 'assistant', messageId: toolId, blockId: toolId, text }
    }
    default: return undefined
  }
}

function decisionOption(decision: unknown): NativeAgentPermissionOption | undefined {
  switch (decision) {
    case 'accept': return { id: decision, label: 'Allow once', kind: 'allow_once', scope: 'once', action: 'allowOnce' }
    case 'acceptForSession': return { id: decision, label: 'Allow for this session', kind: 'allow_always', scope: 'session', action: 'allowAlways' }
    case 'decline': return { id: decision, label: 'Decline', kind: 'reject_once', scope: 'once', action: 'denyAndContinue' }
    case 'cancel': return { id: decision, label: 'Cancel', kind: 'reject_once', action: 'stopTurn' }
  }
  if ('acceptWithExecpolicyAmendment' in fields(decision)) {
    return { id: 'execPolicy', label: 'Allow and update command rule', kind: 'allow_always', scope: 'persistent' }
  }
  if ('applyNetworkPolicyAmendment' in fields(decision)) {
    return { id: 'networkPolicy', label: 'Apply network rule', kind: 'other', scope: 'persistent' }
  }
  return undefined
}

function nativeStop(status: unknown): NativeAgentStopReason {
  switch (status) {
    case 'completed': return 'completed'
    case 'interrupted': return 'stopped'
    case 'failed': return 'failed'
    default: return 'unknown'
  }
}

function protocolError(error: Fields): DriverEvent {
  const code = error.codexErrorInfo
  let failure: NativeAgentFailure
  switch (code) {
    case 'usageLimitExceeded': failure = new NativeAgentFailure('QUOTA_EXHAUSTED'); break
    case 'rateLimitExceeded': failure = new NativeAgentFailure('RATE_LIMITED', true); break
    case 'contextWindowExceeded': failure = new NativeAgentFailure('CONTEXT_LIMIT'); break
    case 'unauthorized': failure = new NativeAgentFailure('AUTH_REQUIRED'); break
    default: failure = new NativeAgentFailure('PROTOCOL', true)
  }
  return { type: 'error', ...failure.result }
}

function replay(thread: Fields): ReplayTurn[] {
  if (!Array.isArray(thread.turns)) return []
  return thread.turns.slice(-100).flatMap((value: unknown) => {
    const turn = fields(value)
    const key = str(turn.id, 512)
    if (key === undefined || turn.status === 'inProgress' || !Array.isArray(turn.items)) return []
    const events = turn.items.slice(0, 100).flatMap<DriverEvent>((raw: unknown) => {
      const item = fields(raw)
      const id = str(item.id, 512)
      if (id === undefined) return []
      if (item.type === 'userMessage' && Array.isArray(item.content)) {
        const text = item.content.map(fields).filter(part => part.type === 'text')
          .map(part => str(part.text, 16_384) ?? '').join('').slice(0, 65_536)
        return [{ type: 'message.final' as const, role: 'user' as const, messageId: id, blockId: id, text }]
      }
      if (item.type === 'reasoning' && Array.isArray(item.summary)) {
        const text = item.summary.map(part => str(part, 4096) ?? '').join('\n').slice(0, 16_384)
        return [{ type: 'message.final' as const, role: 'thought' as const, messageId: id, blockId: id, text }]
      }
      const event = toolEvent(item, true)
      return event === undefined ? [] : [event]
    })
    return [{ key, events, reason: nativeStop(turn.status) }]
  })
}

async function initialize(wire: CodexWire, signal: AbortSignal, interactions = false): Promise<void> {
  await wire.request('initialize', {
    clientInfo: { name: 'paperstation', version: '1' },
    ...(interactions ? { capabilities: { experimentalApi: true } } : {}),
  }, signal)
  wire.send({ method: 'initialized' })
}

async function applyApiKey(wire: CodexWire, key: string | undefined, signal: AbortSignal): Promise<void> {
  if (key === undefined) return
  const result = fields(await wire.request('account/login/start', { type: 'apiKey', apiKey: key }, signal))
  if (result.type !== 'apiKey') throw new NativeAgentFailure('AUTH_REQUIRED')
}

async function codexLogin(command: NativeAgentLaunch, signal: AbortSignal, fixture: boolean): Promise<NativeLogin> {
  signal.throwIfAborted()
  const cwd = await mkdtemp(join(tmpdir(), 'paperstation-codex-login-'))
  const finished = Promise.withResolvers<boolean>()
  const process = launchNativeAgent(command, cwd)
  let loginId: string | undefined
  let completion: Fields | undefined
  const wire = new CodexWire(process, (method, params) => {
    if (method !== 'account/login/completed') return
    if (loginId === undefined) completion = params
    else if (params.loginId === loginId) finished.resolve(params.success === true)
  }, () => { finished.resolve(false) })
  let timeout: ReturnType<typeof setTimeout> | undefined
  const cleanup = async (): Promise<void> => {
    clearTimeout(timeout)
    try { await wire.close() } finally { await rm(cwd, { recursive: true, force: true }) }
  }
  const setup = AbortSignal.any([signal, AbortSignal.timeout(HANDSHAKE_MS)])
  try {
    await initialize(wire, setup)
    const result = fields(await wire.request('account/login/start', { type: 'chatgpt' }, setup))
    loginId = str(result.loginId, 1024)
    const url = str(result.authUrl, 8192)
    if (result.type !== 'chatgpt' || loginId === undefined || url === undefined) throw new NativeAgentFailure('PROTOCOL')
    if (completion?.loginId === loginId) finished.resolve(completion.success === true)
    timeout = setTimeout(() => { finished.resolve(false) }, 5 * 60_000)
    timeout.unref()
    const done = finished.promise.finally(cleanup)
    return {
      ...(fixture ? {} : { target: { kind: 'browser' as const, url } }),
      done,
      async cancel() {
        await wire.request('account/login/cancel', { loginId }, AbortSignal.timeout(1_000)).catch(() => undefined)
        finished.resolve(false)
        await done
      },
    }
  } catch (error) {
    await cleanup()
    throw error
  }
}

function checkThread(thread: Fields, cwd: string, expected?: string): string {
  const id = str(thread.id, 512)
  const reported = str(thread.cwd, 32_768)
  if (!id || (expected !== undefined && id !== expected)
    || (process.platform === 'win32' ? reported?.toLowerCase() !== cwd.toLowerCase() : reported !== cwd)) {
    throw new NativeAgentFailure('SESSION_UNAVAILABLE')
  }
  return id
}

async function codexModels(wire: CodexWire, setup: AbortSignal): Promise<unknown[]> {
  const models: unknown[] = []
  let cursor: string | undefined
  for (let page = 0; page < 4; page += 1) {
    const reply = fields(await wire.request('model/list', { cursor, limit: 50 }, setup).catch(() => undefined))
    if (Array.isArray(reply.data)) models.push(...reply.data.slice(0, 50))
    const next = str(reply.nextCursor, 2048)
    if (next === undefined || next === cursor) break
    cursor = next
  }
  return models
}

async function codexModes(wire: CodexWire, setup: AbortSignal): Promise<{ id: string; label: string }[]> {
  const { data } = fields(await wire.request('collaborationMode/list', {}, setup).catch(() => undefined))
  if (!Array.isArray(data)) return []
  return ['default', 'plan'].flatMap((id) => {
    const preset = data.map(fields).find(item => item.mode === id)
    return preset === undefined ? [] : [{ id, label: str(preset.name, 128) || id }]
  })
}

/**
 * Assemble the persistent app-server driver.
 * @param find Resolve the selected installed executable or the opted-in test program.
 * @param fixture Whether the program is a locally supplied synthetic fixture.
 * @returns Native status and conversation setup.
 */
export function createNativeCodexDriver(
  find: (mode?: NativeAgentAuthMode) => Promise<NativeAgentLaunch | undefined>, fixture = false,
): NativeAgentDriver {
  function checkVersion(command: NativeAgentLaunch, retry = false, signal?: AbortSignal): ReturnType<typeof readCodexVersion> {
    return readCodexVersion(command.executable, {
      ...(fixture ? { prefix: command.args } : {}), retry, ...(signal === undefined ? {} : { signal }),
    })
  }

  async function compatibleLaunch(mode: NativeAgentAuthMode, signal: AbortSignal): Promise<NativeAgentLaunch> {
    signal.throwIfAborted()
    const command = await find(mode)
    if (command === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
    const result = await checkVersion(command, false, signal)
    signal.throwIfAborted()
    if (result.state === 'unavailable') throw new NativeAgentFailure('IO_FAILURE', true)
    if (result.state === 'outdated') throw new NativeAgentFailure('INCOMPATIBLE')
    return command
  }

  async function auxiliary<T>(
    command: NativeAgentLaunch, cwd: string, signal: AbortSignal,
    work: (wire: CodexWire, setup: AbortSignal) => Promise<T>, interactions = false,
  ): Promise<T> {
    const setup = AbortSignal.any([signal, AbortSignal.timeout(HANDSHAKE_MS)])
    setup.throwIfAborted()
    const process = launchNativeAgent(command, cwd)
    const wire = new CodexWire(process, (_method, _params, id) => {
      if (id !== undefined) wire.send({ id, error: { code: -32601, message: 'Unsupported background request' } })
    }, () => {})
    try {
      await initialize(wire, setup, interactions)
      await applyApiKey(wire, command.apiKey, setup)
      return await work(wire, setup)
    } finally { await wire.close() }
  }
  return {
    async status(mode, retryVersion): Promise<NativeAgentProviderStatus> {
      const found = await find()
      const details = { providerId: 'codex', name: 'Codex', capabilities: { historyList: true, historyLoad: true, fork: true } } as const
      if (found === undefined) return { ...details, state: 'notInstalled', authMethods: [] }
      const compatibility = await checkVersion(found, retryVersion)
      if (compatibility.state === 'unavailable') {
        return { ...details, state: 'versionCheckFailed', authMethods: [], capabilities: {},
          ...(compatibility.repeated ? { repeatedVersionFailure: true } : {}),
        }
      }
      if (compatibility.state === 'outdated') {
        return { ...details, state: 'incompatible', authMethods: [], capabilities: {},
          version: compatibility.version, requiredVersion: compatibility.requiredVersion,
        }
      }
      const { version } = compatibility
      const authMethods = [{ id: 'chatgpt', label: 'ChatGPT', kind: 'browser' }, { id: 'apiKey', label: 'API Key', kind: 'apiKey' }] as const
      if (mode === 'apiKey') return { ...details, state: 'authUnknown', authMethods, version }
      const cwd = await mkdtemp(join(tmpdir(), 'paperstation-codex-probe-'))
      try {
        const state = await auxiliary(found, cwd, AbortSignal.timeout(HANDSHAKE_MS), async (wire, signal) => {
          const result = fields(await wire.request('account/read', { refreshToken: false }, signal))
          return result.account === null && result.requiresOpenaiAuth === true ? 'authRequired'
            : result.account != null || result.requiresOpenaiAuth === false ? 'ready' : 'authUnknown'
        }).catch(() => fixture ? 'ready' as const : 'authUnknown' as const)
        return { ...details, state, authMethods, version }
      } finally {
        await rm(cwd, { recursive: true, force: true })
      }
    },
    async beginLogin(method, signal) {
      if (method !== 'chatgpt') throw new NativeAgentFailure('UNSUPPORTED')
      return codexLogin(await compatibleLaunch('native', signal), signal, fixture)
    },
    async connect(conversation, resumeId, signal, paper, sessionTempDirectory) {
      const command = await compatibleLaunch(conversation.authMode, signal)
      return connectCodex(command, conversation.project.cwd, resumeId, signal, paper, sessionTempDirectory)
    },
    async previewConfig(conversation, signal) {
      const command = await compatibleLaunch(conversation.authMode, signal)
      const cwd = conversation.project.cwd
      return auxiliary(command, cwd, signal, async (wire, setup) => {
        const opened = fields(await wire.request('thread/start', { cwd, ephemeral: true }, setup))
        if (fields(opened.thread).ephemeral !== true) throw new NativeAgentFailure('INCOMPATIBLE')
        const [models, modes] = await Promise.all([codexModels(wire, setup), codexModes(wire, setup)])
        return new CodexSettings(opened, models, cwd, modes).options()
      }, true)
    },
    async listHistory(scope, cursor, signal) {
      const command = await compatibleLaunch(scope.authMode, signal)
      return auxiliary(command, scope.project.cwd, signal, async (wire, setup) => {
        const result = fields(await wire.request('thread/list', {
          cwd: scope.project.cwd, cursor, limit: 25, sortKey: 'updated_at', archived: false, sourceKinds: ['cli', 'appServer'],
        }, setup))
        if (!Array.isArray(result.data)) throw new NativeAgentFailure('PROTOCOL')
        const entries = result.data.slice(0, 25).map(fields).flatMap((thread) => {
          const id = str(thread.id, 512)
          const cwd = str(thread.cwd, 32_768)
          if (!id || !cwd || thread.ephemeral === true || typeof thread.parentThreadId === 'string') return []
          return [{
            id, cwd,
            title: str(thread.name, 120) || str(thread.preview, 120) || '',
            updatedAt: (number(thread.updatedAt) ?? 0) * 1000,
            origin: thread.source === 'cli' ? 'terminal' as const : 'other' as const,
            ...(fields(thread.status).type === 'active' ? { externalBusy: true } : {}),
          }]
        })
        return { entries, nextCursor: str(result.nextCursor, 2048) ?? null, available: true }
      })
    },
    async verifyHistory(scope, nativeId, signal) {
      const command = await compatibleLaunch(scope.authMode, signal)
      await auxiliary(command, scope.project.cwd, signal, async (wire, setup) => {
        const result = fields(await wire.request('thread/read', { threadId: nativeId, includeTurns: false }, setup))
        checkThread(fields(result.thread), scope.project.cwd, nativeId)
      })
    },
    async readHistory(scope, nativeId, signal) {
      const command = await compatibleLaunch(scope.authMode, signal)
      return auxiliary(command, scope.project.cwd, signal, async (wire, setup) => {
        const result = fields(await wire.request('thread/read', { threadId: nativeId, includeTurns: true }, setup))
        const thread = fields(result.thread)
        checkThread(thread, scope.project.cwd, nativeId)
        return replay(thread)
      })
    },
    async forkHistory(scope, nativeId, signal) {
      const command = await compatibleLaunch(scope.authMode, signal)
      return auxiliary(command, scope.project.cwd, signal, async (wire, setup) => {
        const source = fields(await wire.request('thread/read', { threadId: nativeId, includeTurns: false }, setup))
        checkThread(fields(source.thread), scope.project.cwd, nativeId)
        const result = fields(await wire.request('thread/fork', { threadId: nativeId, cwd: scope.project.cwd }, setup))
        const thread = fields(result.thread)
        const id = checkThread(thread, scope.project.cwd)
        if (id === nativeId) throw new NativeAgentFailure('PROTOCOL')
        return { id, title: str(thread.name, 120) || str(thread.preview, 120) || '', turns: replay(thread) }
      })
    },
  }
}

async function connectCodex(
  command: NativeAgentLaunch, cwd: string, resumeId: string | undefined, signal: AbortSignal,
  paper?: NativePaperConnection, sessionTempDirectory?: string,
): Promise<NativeAgentConnection> {
  const tempDirectory = paper?.tempDirectory ?? sessionTempDirectory
  const process = launchNativeAgent(command, cwd, paper)
  let running: Running | undefined
  let threadId: string | undefined
  const wire = new CodexWire(process, (method, params, id) => {
    if (id !== undefined) {
      const origin = running
      void serverRequest(wire, method, params, id, threadId, origin).catch(() => {
        if (running === origin) origin?.finished.reject(new NativeAgentFailure('PROTOCOL', true))
      })
      return
    }
    const turn = running
    if (turn === undefined) return
    if (method === 'account/rateLimits/updated') {
      const quota = codexQuota(params.rateLimits)
      if (quota !== undefined) turn.input.emit(quota)
      return
    }
    if (params.threadId !== threadId) return
    const notifiedId = str(params.turnId, 512) ?? str(fields(params.turn).id, 512)
    if (notifiedId !== undefined && turn.id !== undefined && notifiedId !== turn.id) return
    if (method === 'turn/started' && notifiedId !== undefined) {
      turn.id = notifiedId
      if (turn.cancelled) void interrupt().catch(() => undefined)
      return
    }
    if (notifiedId === undefined || turn.id === undefined) return
    if (method === 'turn/completed') {
      const state = fields(params.turn)
      if (state.error != null) turn.input.emit(protocolError(fields(state.error)))
      turn.finished.resolve(nativeStop(state.status))
      return
    }
    if (method === 'thread/tokenUsage/updated') {
      for (const event of codexUsage(params.tokenUsage)) turn.input.emit(event)
      return
    }
    const event = eventOf(method, params, turn)
    if (event !== undefined) turn.input.emit(event)
  }, (error) => { running?.finished.reject(error) })

  async function interrupt(): Promise<void> {
    const turn = running
    if (turn === undefined) return
    turn.cancelled = true
    if (turn.id === undefined || turn.interruptSent) return
    turn.interruptSent = true
    await wire.request('turn/interrupt', { threadId, turnId: turn.id }, AbortSignal.timeout(2_000))
  }

  try {
    const setup = AbortSignal.any([signal, AbortSignal.timeout(HANDSHAKE_MS)])
    await initialize(wire, setup, true)
    await applyApiKey(wire, command.apiKey, setup)
    const config = { ...FORM_CONFIG, ...(paper === undefined ? {} : { 'mcp_servers.pp_paper': {
      url: paper.mcp.url, http_headers: { Authorization: paper.mcp.authorization },
      // This turn's Host endpoint validates its tools and leaves author decisions pending.
      default_tools_approval_mode: 'approve',
    } }) }
    const opened = fields(await (resumeId === undefined
      ? wire.request('thread/start', { cwd, config }, setup)
      : wire.request('thread/resume', { threadId: resumeId, cwd, excludeTurns: true, config }, setup)))
    threadId = str(fields(opened.thread).id, 512)
    if (threadId === undefined || (resumeId !== undefined && threadId !== resumeId)) throw new NativeAgentFailure('PROTOCOL')
    const [models, modes] = await Promise.all([codexModels(wire, setup), codexModes(wire, setup)])
    if (paper !== undefined) {
      await wire.request('mcpServerStatus/list', { threadId, serverName: 'pp_paper', detail: 'full' }, setup)
    }
    signal.throwIfAborted()
    const settings = new CodexSettings(opened, models, cwd, modes)
    return {
      id: threadId, capabilities: { images: true, historyList: true, historyLoad: true, fork: true, configuration: true, form: true },
      ...(command.apiKey === undefined ? {} : { privateKey: command.apiKey }),
      configuration: () => settings.options(),
      configure: (key, value) => Promise.resolve(settings.stage(key, value)),
      async prompt(input) {
        const active: Running = { input, finished: Promise.withResolvers(), offsets: new Map(), cancelled: false, interruptSent: false }
        running = active
        // Attach an observer before staging images or waiting for turn/start so a fast process exit is contained.
        void active.finished.promise.catch(() => undefined)
        let folder: string | undefined
        try {
          if (input.images !== undefined && input.images.length > 0) {
            folder = await mkdtemp(join(tempDirectory ?? tmpdir(), 'paperstation-native-image-'))
          }
          if (active.cancelled) return 'stopped'
          const rpcInput: Fields[] = []
          if (tempDirectory !== undefined) rpcInput.push({ type: 'text', text: describeSessionTemp(tempDirectory, paper !== undefined), text_elements: [] })
          rpcInput.push({ type: 'text', text: input.text, text_elements: [] })
          for (const [index, image] of (input.images ?? []).entries()) {
            if (folder === undefined) break
            const path = join(folder, String(index + 1) + '.' + image.mediaType.slice('image/'.length))
            await writeFile(path, image.data, { flag: 'wx', mode: 0o600 })
            rpcInput.push({ type: 'localImage', path })
          }
          if (active.cancelled) return 'stopped'
          const reply = fields(await wire.request('turn/start', {
            threadId, input: rpcInput, ...settings.turnArguments(),
          }, AbortSignal.timeout(TURN_START_MS)))
          const started = str(fields(reply.turn).id, 512)
          if (started === undefined || (active.id !== undefined && active.id !== started)) throw new NativeAgentFailure('PROTOCOL')
          active.id = started
          input.bindNativeTurn?.(started)
          if (settings.applied()) input.emit({ type: 'config.changed', options: settings.options() })
          if (active.cancelled) void interrupt().catch(() => undefined)
          return await active.finished.promise
        } finally {
          running = undefined
          if (folder !== undefined) await rm(folder, { recursive: true, force: true })
        }
      },
      cancel: interrupt,
      close: () => wire.close(),
    }
  } catch (error) {
    await wire.close()
    throw error
  }
}

async function serverRequest(
  wire: CodexWire, method: string, params: Fields, id: RpcId, threadId: string | undefined, active: Running | undefined,
): Promise<void> {
  const owned = active !== undefined && !active.cancelled && params.threadId === threadId && params.turnId === active.id
  if (!owned) {
    wire.send({ id, error: { code: -32601, message: 'This request is unavailable in this client' } })
    return
  }
  if (method === 'item/tool/requestUserInput' || method === 'tool/requestUserInput') {
    const questions = codexQuestions(params)
    const answer = questions.length === 0 ? undefined : await active.input.input?.({
      message: 'Codex needs your input', fields: questions,
      ...(typeof params.itemId === 'string' ? { toolId: params.itemId } : {}),
    }, number(params.autoResolutionMs))
    const answers = Object.fromEntries(questions.flatMap((question) => {
      const value = answer?.[question.id]
      return typeof value === 'string' ? [[question.id, { answers: [value] }]] : []
    }))
    wire.send({ id, result: { answers } })
    return
  }
  if (method === 'item/permissions/requestApproval') {
    const requested = fields(params.permissions)
    const reason = str(params.reason, 4096)
    const network = fields(requested.network).enabled === true
    const fileSystem = requested.fileSystem !== null && requested.fileSystem !== undefined ? fields(requested.fileSystem) : undefined
    const selected = await active.input.permission({
      toolId: str(params.itemId, 512) ?? String(id), title: 'Additional permissions',
      ...(reason === undefined ? {} : { description: reason }),
      risk: network ? 'network' : 'outsideSandbox',
      options: [
        { id: 'turn', kind: 'allow_once', scope: 'turn', action: 'allowOnce', label: 'Allow for this turn' },
        { id: 'session', kind: 'allow_always', scope: 'session', action: 'allowAlways', label: 'Allow for this session' },
        { id: 'deny', kind: 'reject_once', scope: 'once', action: 'denyAndContinue', label: 'Decline' },
      ],
    })
    const approved = selected === 'turn' || selected === 'session'
    wire.send({
      id, result: {
        permissions: approved ? {
          ...(network ? { network: { enabled: true } } : {}), ...(fileSystem === undefined ? {} : { fileSystem }),
        } : {},
        scope: selected === 'session' ? 'session' : 'turn',
      },
    })
    return
  }
  if (method !== 'item/commandExecution/requestApproval' && method !== 'item/fileChange/requestApproval') {
    wire.send({ id, error: { code: -32601, message: 'This request is unavailable in this client' } })
    return
  }

  const decisions: unknown[] = Array.isArray(params.availableDecisions)
    ? params.availableDecisions.slice(0, 16) : ['accept', 'acceptForSession', 'decline', 'cancel']
  const options = new Map<string, { option: NativeAgentPermissionOption; decision: unknown }>()
  for (const decision of decisions) {
    const option = decisionOption(decision)
    if (option !== undefined && !options.has(option.id)) options.set(option.id, { option, decision })
  }
  const reason = str(params.reason, 4096)
  const selected = options.size === 0 ? undefined : await active.input.permission({
    toolId: str(params.itemId, 512) ?? String(id),
    title: method === 'item/commandExecution/requestApproval' ? str(params.command, 512) ?? 'Command' : 'File change',
    ...(reason === undefined ? {} : { description: reason }),
    ...(params.networkApprovalContext == null ? {} : { risk: 'network' }),
    options: [...options.values()].map(value => value.option),
  })
  const decision = selected === undefined ? undefined : options.get(selected)?.decision
  wire.send({ id, result: { decision: decision ?? 'cancel' } })
}

function eventOf(method: string, params: Fields, active: Running): DriverEvent | undefined {
  switch (method) {
    case 'item/started':
    case 'item/completed': return toolEvent(fields(params.item), method === 'item/completed')
    case 'turn/plan/updated': {
      if (!Array.isArray(params.plan)) return undefined
      const explanation = str(params.explanation, 4096)
      return {
        type: 'plan.changed', planId: active.id ?? 'plan', ...(explanation === undefined ? {} : { explanation }),
        entries: params.plan.slice(0, 100).map(fields).flatMap((step, index) => {
          const text = str(step.step, 1024)
          if (text === undefined) return []
          const status = step.status === 'inProgress' || step.status === 'completed' ? step.status : 'pending'
          return [{ id: String(index), text, status }]
        }),
      }
    }
    case 'item/agentMessage/delta':
    case 'item/reasoning/summaryTextDelta':
    case 'item/reasoning/textDelta': {
      const messageId = str(params.itemId, 512)
      const text = str(params.delta)
      if (messageId === undefined || text === undefined) return undefined
      const role = method === 'item/agentMessage/delta' ? 'assistant' : 'thought'
      const block = role === 'assistant' ? messageId : [messageId, method, params.summaryIndex ?? params.contentIndex ?? 0].join(':')
      return { type: 'message.delta', messageId, blockId: block, role, text }
    }
    case 'item/commandExecution/outputDelta':
    case 'item/fileChange/outputDelta': {
      const toolId = str(params.itemId, 512)
      const text = str(params.delta)
      if (toolId === undefined || text === undefined) return undefined
      const offset = active.offsets.get(toolId) ?? 0
      if (offset >= 32_768) return undefined
      const portion = text.slice(0, 32_768 - offset)
      active.offsets.set(toolId, offset + portion.length)
      return { type: 'tool.outputDelta', toolId, offset, text: portion, truncated: portion.length !== text.length || offset + portion.length === 32_768 }
    }
    case 'error': return params.willRetry === true ? undefined : protocolError(fields(params.error))
    default: return undefined
  }
}

function codexQuestions(params: Fields): NativeAgentInputField[] {
  if (!Array.isArray(params.questions)) return []
  return params.questions.slice(0, 32).map(fields).flatMap((question) => {
    const id = str(question.id, 256)
    const label = str(question.header, 256)
    if (!id || id === '__proto__' || !label) return []
    const description = str(question.question, 4096)
    const options = Array.isArray(question.options) && question.isSecret !== true
      ? question.options.slice(0, 64).map(fields).flatMap((option) => {
        const label = str(option.label, 1024)
        const description = str(option.description, 1024)
        return label === undefined ? [] : [{ id: label, label, ...(description === undefined ? {} : { description }) }]
      }) : []
    return [{
      id, label, ...(description === undefined ? {} : { description }),
      type: options.length > 0 ? 'single' as const : 'text' as const, required: true,
      ...(options.length === 0 ? {} : { options, ...(question.isOther === true ? { allowOther: true } : {}) }),
      ...(question.isSecret === true ? { secret: true } : {}),
    }]
  })
}

function codexUsage(value: unknown): DriverEvent[] {
  const usage = fields(value)
  const events = (['last', 'total'] as const).flatMap<DriverEvent>((key) => {
    const row = fields(usage[key])
    const input = number(row.inputTokens)
    const output = number(row.outputTokens)
    const cachedInput = number(row.cachedInputTokens)
    const reasoning = number(row.reasoningOutputTokens)
    if (input === undefined || output === undefined) return []
    return [{
      type: 'usage.updated', scope: key === 'last' ? 'turn' : 'session', input, output,
      ...(cachedInput === undefined ? {} : { cachedInput }),
      ...(reasoning === undefined ? {} : { reasoning }),
    }]
  })
  const used = number(fields(usage.last).totalTokens)
  const limit = number(usage.modelContextWindow)
  if (used !== undefined && limit !== undefined) events.push({ type: 'usage.updated', scope: 'context', used, limit })
  return events
}

function codexQuota(value: unknown): DriverEvent | undefined {
  const snapshot = fields(value)
  const name = str(snapshot.limitName, 160)
  const limits = ['primary', 'secondary'].flatMap((id) => {
    const window = fields(snapshot[id])
    const usedPercent = number(window.usedPercent)
    const windowDurationMins = number(window.windowDurationMins)
    const resetsAt = number(window.resetsAt)
    return usedPercent === undefined ? [] : [{
      id, usedPercent, displayName: name ?? id,
      ...(windowDurationMins === undefined ? {} : { windowDurationMins }),
      ...(resetsAt === undefined ? {} : { resetsAt: resetsAt * 1_000 }),
    }]
  })
  return limits.length === 0 ? undefined : { type: 'quota.updated', limits }
}
