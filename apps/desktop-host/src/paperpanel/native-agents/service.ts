/** Own the live native conversations and their pending Desktop interactions. */
import { SessionTempDirectories } from '../session-temp.ts'
import { randomUUID } from 'node:crypto'
import type {
  NativeAgentAnswer, NativeAgentAuthMode, NativeAgentCapabilities, NativeAgentConfigOption, NativeAgentConversation,
  NativeAgentConversationId, NativeAgentEvent, NativeAgentInteraction,
  NativeAgentInteractionId, NativeAgentPermissionOption, NativeAgentSidebarProcess, NativeAgentSidebarResult, NativeAgentProvider,
  NativeAgentProviderStatus, NativeAgentStopReason,
  NativeAgentTurnId,
} from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'
import { NativeAgentLogins, type NativeAgentKey, type NativeAgentKeys, type NativeLogin } from './auth.ts'
import { NativeAgentHistory, type HistoryPage, type HistoryScope, type ReplayTurn } from './history.ts'
import { validNativeAnswer } from './input.ts'
import { NativeAgentRedaction } from './redaction.ts'
import { NativeAgentStore } from './store.ts'
import { NativeAgentOptionCatalog } from './option-catalog.ts'
import type { NativeSelectedImage } from './images.ts'
import type { LegacyNativeReference } from '../runtime/cli-conversation.ts'

const PROVIDER_LABEL = { 'claude-code': 'Claude Code', codex: 'Codex', codebuddy: 'CodeBuddy' }
const PROVIDERS = Object.keys(PROVIDER_LABEL) as NativeAgentProvider[]
const MAX_LIVE = 3
const IDLE_MS = 5 * 60_000
const CANCEL_MS = 2_000
const MAX_PENDING = 16
const INPUT_TIMEOUT_MS = 5 * 60_000
// Leave time for reaping and comparison before the one-hour manuscript snapshot expires.
const MAX_PAPER_TURN_MS = 50 * 60_000

/** Events a provider can emit during a turn. Host lifecycle events are emitted separately. */
export type DriverEvent = Exclude<NativeAgentEvent,
  { type: 'turn.started' | 'turn.state' | 'turn.ended' | 'interaction.resolved' | 'sidebar.result' | 'sidebar.action' }
  | NativeAgentInteraction>

function effectiveValue(options: readonly NativeAgentConfigOption[] | undefined, key: string): string | boolean | undefined {
  const option = options?.find(item => item.key === key)
  return option?.pendingValue ?? option?.currentValue
}

function optionsWithDraft(
  options: readonly NativeAgentConfigOption[], choices: readonly { readonly key: string; readonly value: string | boolean }[],
): readonly NativeAgentConfigOption[] {
  const model = options.find(option => option.category === 'model')
  const stagedModel = choices.find(row => row.key === model?.key)
  const switchedModel = stagedModel !== undefined && stagedModel.value !== model?.currentValue
  const defaultEffort = model?.options?.find(option => option.id === stagedModel?.value)?.defaultEffort

  return options.map((option) => {
    const saved = choices.find(row => row.key === option.key)
    const staged = saved === undefined || option.currentValue === saved.value ? option : { ...option, pendingValue: saved.value }
    if (!switchedModel || option.category !== 'thought_level') return staged

    // An empty conversation has no provider session to report the new model's defaults.
    const { defaultValue: _oldDefault, ...effort } = staged
    return defaultEffort === undefined ? effort : { ...effort, defaultValue: defaultEffort }
  })
}

function requireChoice(options: readonly NativeAgentConfigOption[] | undefined, key: string, value: string | boolean) {
  const option = options?.find(item => item.key === key)
  if (option === undefined || option.readOnly === true) throw new NativeAgentFailure('UNSUPPORTED')
  const choice = option.options?.find(item => item.id === value)
  if (choice === undefined && (typeof option.currentValue !== 'boolean' || typeof value !== 'boolean')) {
    throw new NativeAgentFailure('INVALID_REQUEST')
  }
  return { option, choice }
}

type InputRequest = Omit<Extract<NativeAgentInteraction, { type: 'input.requested' }>, 'type' | 'requestId'>

export interface NativeAgentTurnInput {
  readonly text: string
  readonly images?: readonly NativeSelectedImage[]
  readonly bindNativeTurn?: (id: string) => void
  readonly emit: (event: DriverEvent) => void
  readonly input?: (request: InputRequest, timeoutMs?: number) => Promise<NativeAgentAnswer | undefined>
  readonly permission: (request: {
    readonly toolId: string
    readonly title: string
    readonly description?: string
    readonly risk?: 'outsideSandbox' | 'network'
    readonly planText?: string
    readonly options: readonly NativeAgentPermissionOption[]
  }, timeoutMs?: number) => Promise<string | undefined>
}

export interface NativeAgentConnection {
  readonly id: string
  readonly capabilities: NativeAgentCapabilities
  readonly privateKey?: string
  prompt(input: NativeAgentTurnInput): Promise<NativeAgentStopReason>
  cancel(): Promise<void>
  close(): Promise<void>
  configuration?(): readonly NativeAgentConfigOption[]
  configure?(key: string, value: string | boolean, signal: AbortSignal): Promise<readonly NativeAgentConfigOption[]>
}

export interface NativePaperConnection {
  readonly sandbox?: string
  readonly tempDirectory: string
  readonly leasePath?: string
  readonly registerProcess?: (owned: Pick<NativeAgentConnection, 'close'>) => void
  readonly mcp: { readonly url: string; readonly authorization: string }
}

export interface NativePaperInput {
  readonly expectedDraft?: { readonly revisionId: string; readonly draftSeq: number }
  readonly issueIds?: readonly string[]
  readonly editRequested?: true
  readonly reviewAfter?: true
}

export interface NativeAgentPaperRound {
  readonly cwd: string
  readonly text: string
  readonly connection: NativePaperConnection
  readonly catalog: Promise<void>
  revoke(): Promise<void>
  seal?(): Promise<readonly NativeAgentSidebarProcess[]>
  finish(): Promise<NativeAgentSidebarResult>
  dispose(reaped: boolean): Promise<void>
}

type PreparePaperRound = (
  conversation: NativeAgentConversation, turnId: NativeAgentTurnId, text: string, signal: AbortSignal, input?: NativePaperInput,
) => Promise<NativeAgentPaperRound>

interface NativePaperScope {
  readonly catalog: NativeAgentOptionCatalog
  readonly catalogProject: NativeAgentConversation['project']
  readonly prepare: PreparePaperRound
}

export interface NativeAgentDriver {
  status(authMode?: NativeAgentAuthMode, retryVersion?: boolean): Promise<NativeAgentProviderStatus>
  /** A sign-in outcome the CLI reported during normal use of its native account. */
  nativeAuthState?(): 'ready' | 'authRequired' | undefined
  beginLogin?(methodId: string, signal: AbortSignal): Promise<NativeLogin>
  previewConfig?(scope: HistoryScope, signal: AbortSignal): Promise<readonly NativeAgentConfigOption[]>
  connect(conversation: NativeAgentConversation, resumeId: string | undefined, signal: AbortSignal,
    paper?: NativePaperConnection, tempDirectory?: string):
  Promise<NativeAgentConnection>
  listHistory?(scope: HistoryScope, cursor: string | undefined, signal: AbortSignal): Promise<HistoryPage>
  verifyHistory?(scope: HistoryScope, nativeId: string, signal: AbortSignal): Promise<void>
  readHistory?(scope: HistoryScope, nativeId: string, signal: AbortSignal): Promise<readonly ReplayTurn[]>
  forkHistory?(scope: HistoryScope, nativeId: string, signal: AbortSignal):
  Promise<{ readonly id: string; readonly title: string; readonly turns: readonly ReplayTurn[] }>
}

type Pending = {
  readonly kind: 'permission'
  readonly event: Extract<NativeAgentInteraction, { type: 'permission.requested' }>
  readonly resolve: (choice: string | undefined) => void
  readonly timer?: ReturnType<typeof setTimeout>
} | {
  readonly kind: 'input'
  readonly event: Extract<NativeAgentInteraction, { type: 'input.requested' }>
  readonly resolve: (answer: NativeAgentAnswer | undefined) => void
  readonly timer: ReturnType<typeof setTimeout>
}

type Run = {
  readonly turnId: NativeAgentTurnId
  readonly startedAt: number
  readonly abort: AbortController
  readonly pending: Map<NativeAgentInteractionId, Pending>
  readonly redact: NativeAgentRedaction
  work: Promise<void>
  cancelTimer?: ReturnType<typeof setTimeout>
  revokePaperTools?: () => Promise<void>
  finalizing?: boolean
}

type Slot = {
  readonly providerId: NativeAgentProvider
  readonly authMode: NativeAgentAuthMode
  run: Run | undefined
  link: NativeAgentConnection | undefined
  tempDirectory?: string
  idleTimer: ReturnType<typeof setTimeout> | undefined
  lastUsed: number
  configuring?: { readonly abort: AbortController; readonly work: Promise<unknown> }
  invalidateOnExit?: boolean
  closing?: Promise<void>
}

/** One instance for the Desktop Host. Driver callbacks are scoped to the turn which registered them. */
export class NativeAgentService {
  private readonly tempDirectories: SessionTempDirectories
  readonly history: NativeAgentHistory
  readonly logins: NativeAgentLogins
  private readonly slots = new Map<NativeAgentConversationId, Slot>()
  private readonly catalog: NativeAgentOptionCatalog
  private catalogStarted = false
  private readonly catalogLifetime = new AbortController()
  private disposed = false

  /**
   * Connect the durable store to the protocol drivers available in this Host.
   * @param store The private local display record.
   * @param drivers The supported native providers.
   * @param keys The Desktop credential provider for opt-in native API keys.
   * @param legacyReference Resolves one already opened legacy chat on explicit continuation.
   * @param catalogPath Optional local file for display-only model and option metadata.
   * @param paper The paper-only lifecycle and shared display catalog, if enabled.
   */
  constructor(
    readonly store: NativeAgentStore, private readonly drivers: Partial<Record<NativeAgentProvider, NativeAgentDriver>>,
    private readonly keys?: NativeAgentKeys, private readonly legacyReference?: (id: string) => Promise<LegacyNativeReference>,
    catalogPath?: string,
    private readonly paper?: NativePaperScope,
  ) {
    this.tempDirectories = new SessionTempDirectories(store.home)
    this.catalog = paper?.catalog ?? new NativeAgentOptionCatalog(catalogPath)
    this.history = new NativeAgentHistory(store, drivers, keys)
    this.logins = new NativeAgentLogins(drivers, (provider) => {
      this.catalog.resetStatus(provider)
      this.catalog.invalidate(provider, 'native')
    })
  }

  /**
   * Reuse provider drivers and display catalogs without exposing paper sessions in Code Agent.
   * @param store The paper-only display database.
   * @param prepare The per-turn private file lifecycle.
   * @returns A service whose connections are scoped to the paper turn.
   */
  paperService(store: NativeAgentStore, prepare: PreparePaperRound): NativeAgentService {
    return new NativeAgentService(store, this.drivers, this.keys, undefined, undefined,
      { catalog: this.catalog, catalogProject: this.store.defaultProject, prepare })
  }

  /** Start background metadata reads on the first Code Agent or selector visit. */
  startCatalog(): void {
    if (this.catalogStarted || this.disposed) return
    this.catalogStarted = true
    for (const provider of PROVIDERS) void this.warmCatalog(provider)
  }

  private async warmCatalog(providerId: NativeAgentProvider): Promise<void> {
    const driver = this.drivers[providerId]
    if (driver?.previewConfig === undefined) return
    try {
      const status = await this.probe(providerId)
      if (this.disposed || status.state === 'notInstalled' || status.state === 'incompatible' || status.state === 'versionCheckFailed'
        || status.state === 'checking') return
      const authMode = status.state !== 'ready' && status.apiKeyConfigured === true ? 'apiKey' : 'native'
      if (status.state === 'authRequired' && authMode === 'native') return
      await this.catalog.get({ project: this.store.project(), providerId, authMode }, driver, this.catalogLifetime.signal)
    } catch { /* Opening the model menu can retry an unavailable first load. */ }
  }

  /**
   * Continue one old CLI-backed display in its original native session.
   * @param id The existing main-chat Session ID.
   * @param requestId The Desktop action's idempotency key.
   * @returns The separate native display conversation.
   */
  async continueLegacy(id: string, requestId: string): Promise<NativeAgentConversation> {
    if (this.disposed || this.legacyReference === undefined) throw new NativeAgentFailure('DISABLED')
    const reference = await this.legacyReference(id)
    if (this.disposed) throw new NativeAgentFailure('DISABLED')
    const project = this.store.registerProject(reference.cwd)
    return this.history.continueKnown({ project, providerId: reference.providerId, authMode: 'native' },
      reference.nativeId, id, requestId)
  }

  /**
   * Probe one provider, returning only display information.
   * @param providerId Which agent to probe.
   * @param authMode Native auth or the product's own API key.
   * @param fresh Refresh expired metadata.
   * @param retryVersion Check the installed CLI version again.
   * @returns Installation and capabilities.
   */
  async probe(providerId: NativeAgentProvider, authMode: NativeAgentAuthMode = 'native', fresh = false,
    retryVersion = false,
  ): Promise<NativeAgentProviderStatus> {
    const driver = this.drivers[providerId]
    const status = (driver === undefined ? undefined
      : await (authMode === 'native'
        ? this.catalog.status(driver, providerId, fresh, this.logins.checking(providerId), retryVersion)
        : driver.status(authMode, retryVersion))) ?? {
      providerId, name: PROVIDER_LABEL[providerId], state: 'notInstalled', authMethods: [], capabilities: {},
    }
    const apiKeyConfigured = await this.keys?.configured(providerId) ?? false
    if (authMode === 'native') {
      const observed = status.state === 'authUnknown' || status.state === 'ready' || status.state === 'authRequired'
        ? driver?.nativeAuthState?.() : undefined
      const effective = this.logins.status(observed === undefined ? status : { ...status, state: observed })
      this.catalog.observe(effective)
      return { ...effective, apiKeyConfigured }
    }
    const state = status.state === 'notInstalled' || status.state === 'incompatible' || status.state === 'versionCheckFailed'
      ? status.state : apiKeyConfigured ? 'ready' : 'authRequired'
    return { ...status, state, apiKeyConfigured }
  }

  /**
   * Write or clear a provider's opt-in API key with the existing credential service.
   * @param provider The selected vendor.
   * @param key A new key or undefined to clear it.
   * @returns Whether this provider now has a PaperStation key.
   */
  async updateKey(provider: NativeAgentProvider, key?: NativeAgentKey): Promise<{ configured: boolean }> {
    if (this.keys === undefined) throw new NativeAgentFailure('UNSUPPORTED')
    if (key === undefined) await this.keys.clear(provider)
    else await this.keys.set(provider, key)
    this.catalog.invalidate(provider, 'apiKey')
    const reset = [...this.slots].filter(([, slot]) => slot.providerId === provider && slot.authMode === 'apiKey')
    await Promise.all(reset.map(async ([id, slot]) => {
      if (slot.run !== undefined || slot.configuring !== undefined) slot.invalidateOnExit = true
      else await this.drop(id, slot)
    }))
    return { configured: key !== undefined }
  }

  /**
   * Return effective outstanding requests for a live conversation.
   * @param id The local conversation ID.
   * @returns Unanswered permission requests.
   */
  pending(id: NativeAgentConversationId): NativeAgentInteraction[] {
    const waiting = this.slots.get(id)?.run?.pending
    return waiting === undefined ? [] : [...waiting.values()].map(item => item.event)
  }

  /**
   * Admit one message; a repeated caller request gets the original turn ID.
   * @param id The local conversation ID.
   * @param requestId The caller's idempotency key.
   * @param text The current user's input.
   * @param paperInput Explicit issue and review context for a paper turn.
   * @param images Validated user-selected images for a Code Agent turn.
   * @returns The accepted local turn.
   */
  async prompt(
    id: NativeAgentConversationId, requestId: string, text: string, paperInput?: NativePaperInput, images?: readonly NativeSelectedImage[],
  ): Promise<{ accepted: true; turnId: NativeAgentTurnId }> {
    if (this.disposed) throw new NativeAgentFailure('DISABLED')
    const record = this.store.read(id)
    const existing = this.store.acceptedTurn(id, requestId)
    if (existing !== undefined) return { accepted: true, turnId: existing }
    const driver = this.drivers[record.summary.providerId]
    if (driver === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
    if (this.paper !== undefined && [...this.slots].some(([other, slot]) => slot.run !== undefined
      && this.store.read(other).summary.project.id === record.summary.project.id)) throw new NativeAgentFailure('BUSY', true)
    let slot = this.slots.get(id)
    if (slot?.run !== undefined || slot?.closing !== undefined || slot?.configuring !== undefined) throw new NativeAgentFailure('BUSY', true)
    if (slot === undefined) {
      if (this.slots.size >= MAX_LIVE) {
        await this.evictOldest()
        return this.prompt(id, requestId, text, paperInput, images)
      }
      slot = this.newSlot(record.summary)
      this.slots.set(id, slot)
    }
    const { turnId } = this.store.beginTurn(id, requestId, text, images?.map(image => image.name))
    clearTimeout(slot.idleTimer)
    slot.idleTimer = undefined
    const run: Run = {
      turnId, startedAt: Date.now(), abort: new AbortController(), pending: new Map(),
      redact: new NativeAgentRedaction(), work: Promise.resolve(),
    }
    slot.run = run
    run.work = this.run(record, slot, run, driver, text, paperInput, images).catch(() => {
      // All expected failures get a terminal event inside run. The store may be unavailable here.
      run.abort.abort()
    })
    return { accepted: true, turnId }
  }

  /**
   * Request cancellation of the matching live turn.
   * @param id The local conversation ID.
   * @param turnId The turn displayed by the caller.
   */
  cancel(id: NativeAgentConversationId, turnId: NativeAgentTurnId): void {
    this.store.read(id)
    const slot = this.slots.get(id)
    const run = slot?.run
    if (slot === undefined || run === undefined || run.turnId !== turnId || run.abort.signal.aborted || run.finalizing === true) return
    this.store.write(id, turnId, { type: 'turn.state', phase: 'stopping' })
    run.abort.abort()
    void run.revokePaperTools?.().catch(() => undefined)
    this.resolvePending(id, run)
    const link = slot.link
    if (link === undefined) return
    void link.cancel().catch(() => undefined)
    run.cancelTimer = setTimeout(() => {
      if (slot.run !== run) return
      slot.link = undefined
      void link.close().catch(() => undefined)
    }, CANCEL_MS)
    run.cancelTimer.unref()
  }

  /**
   * Complete one permission request on its owning turn.
   * @param id The local conversation.
   * @param requestId The pending request ID.
   * @param optionId The provider option presented to the user.
   * @param confirmed The user confirmed a high-access transition from this option.
   */
  respondPermission(id: NativeAgentConversationId, requestId: NativeAgentInteractionId, optionId: string, confirmed = false): void {
    const run = this.slots.get(id)?.run
    const pending = run?.pending.get(requestId)
    const choice = pending?.kind === 'permission' ? pending.event.options.find(option => option.id === optionId) : undefined
    if (run === undefined || pending?.kind !== 'permission' || choice === undefined || run.abort.signal.aborted) {
      throw new NativeAgentFailure('INVALID_REQUEST')
    }
    const action = choice.action
    if (action === undefined && pending.event.planText === undefined) throw new NativeAgentFailure('INVALID_REQUEST')
    if (action === 'stopTurn') {
      this.cancel(id, run.turnId)
      return
    }
    if (choice.dangerous === true) {
      const provider = this.store.read(id).summary.providerId
      if (!confirmed && !this.store.confirmedModes(provider)) throw new NativeAgentFailure('POLICY_DENIED')
      this.store.confirmModes(provider)
    }
    const denied = action === 'denyAndContinue' || action === 'denyAndStop'
    this.store.write(id, run.turnId, {
      type: 'interaction.resolved', requestId,
      result: action === undefined ? 'answered' : denied ? 'denied' : 'allowed',
    })
    run.pending.delete(requestId)
    clearTimeout(pending.timer)
    pending.resolve(optionId)
    this.writeWaitingPhase(id, run)
  }

  /**
   * Answer or dismiss the current form without persisting values.
   * @param id The local conversation.
   * @param requestId The pending form ID.
   * @param answer Validated form answers or null to dismiss.
   */
  respondInput(id: NativeAgentConversationId, requestId: NativeAgentInteractionId, answer: NativeAgentAnswer | null): void {
    const run = this.slots.get(id)?.run
    const pending = run?.pending.get(requestId)
    if (run === undefined || pending?.kind !== 'input' || run.abort.signal.aborted
      || (answer !== null && !validNativeAnswer(answer, pending.event.fields))) throw new NativeAgentFailure('INVALID_REQUEST')
    for (const field of pending.event.fields) {
      const value = answer?.[field.id]
      if (field.secret === true && typeof value === 'string') run.redact.add(value)
    }
    this.store.write(id, run.turnId, { type: 'interaction.resolved', requestId, result: answer === null ? 'cancelled' : 'answered' })
    run.pending.delete(requestId)
    clearTimeout(pending.timer)
    pending.resolve(answer ?? undefined)
    this.writeWaitingPhase(id, run)
  }

  /** Preview a draft's metadata without claiming a session or blocking its next action. */
  async draftCatalog(target: NativeAgentConversationId | HistoryScope, exact = false, revalidate?: 'check' | 'refresh'): Promise<{
    options: readonly NativeAgentConfigOption[]
    exact: boolean
  } | null> {
    if (this.disposed) throw new NativeAgentFailure('DISABLED')
    const record = typeof target === 'string' ? this.store.read(target) : undefined
    if (record?.nativeId !== undefined && this.paper === undefined) throw new NativeAgentFailure('INVALID_REQUEST')
    const resolved = record?.summary ?? target
    const scope = typeof resolved === 'string' || this.paper === undefined ? resolved : { ...resolved, project: this.paper.catalogProject }
    if (typeof scope === 'string') throw new NativeAgentFailure('SESSION_UNAVAILABLE')
    const driver = this.drivers[scope.providerId]
    if (driver === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
    if (revalidate !== undefined) {
      this.startCatalog()
      await this.probe(scope.providerId, 'native', true)
    }
    const cached = await this.catalog.peek(scope)
    const result = revalidate !== undefined || (exact && cached?.exact !== true)
      ? { options: await this.catalog.get(scope, driver, this.catalogLifetime.signal, revalidate === 'refresh'), exact: true }
      : cached
    if (result === null || record === undefined) return result
    return { ...result, options: optionsWithDraft(result.options, this.store.draftSettings(record.summary.conversationId)) }
  }

  /**
   * Open the conversation's native options without sending a prompt.
   * @param id The local conversation.
   * @returns The configuration the provider advertises before sending.
   */
  prepareConfig(id: NativeAgentConversationId): Promise<readonly NativeAgentConfigOption[]> {
    return this.withConfiguration(id, async (record, driver, slot, signal) => {
      const { options } = await this.optionsFor(record, driver, slot, signal)
      signal.throwIfAborted()
      const projected = optionsWithDraft(options, this.store.draftSettings(id))
      this.store.recordConfiguration(id, projected)
      return projected
    })
  }

  /**
   * Validate a setting against the provider's catalog and stage it on a draft or apply it to a live session.
   * @param id The local conversation.
   * @param key The native configuration key.
   * @param value The selected option or boolean.
   * @param confirmed The explicit first-use confirmation for high access.
   */
  setConfig(id: NativeAgentConversationId, key: string, value: string | boolean, confirmed: boolean): Promise<void> {
    return this.withConfiguration(id, async (record, driver, slot, signal) => {
      const { link, options } = await this.optionsFor(record, driver, slot, signal)
      signal.throwIfAborted()
      const { option, choice } = requireChoice(options, key, value)
      const provider = record.summary.providerId
      if (choice?.dangerous === true && !confirmed && !this.store.confirmedModes(provider)) throw new NativeAgentFailure('POLICY_DENIED')
      const pending = this.store.draftSettings(id)
      if (link === undefined) {
        const staged = [...pending.filter(row => row.key !== key), { key, value }]
        this.store.recordConfiguration(id, optionsWithDraft(options, staged), { key, value })
      } else {
        if (link.configure === undefined) throw new NativeAgentFailure('UNSUPPORTED')
        const updated = await link.configure(key, value, signal)
        signal.throwIfAborted()
        if (option.category === 'model' && effectiveValue(updated, key) !== value) throw new NativeAgentFailure('PROTOCOL', true)
        const retained = provider === 'claude-code' ? updated.find(row => row.category === 'model')?.key : undefined
        const staged = key === retained || pending.some(row => row.key === key) ? { key, value } : undefined
        const modelChoice = [...pending.filter(row => row.key !== key), ...staged === undefined ? [] : [staged]]
          .filter(row => row.key === retained)
        this.store.recordConfiguration(id, optionsWithDraft(updated, modelChoice), staged)
      }
      if (choice?.dangerous === true) this.store.confirmModes(provider)
    })
  }

  private async optionsFor(
    record: ReturnType<NativeAgentStore['read']>, driver: NativeAgentDriver, slot: Slot, signal: AbortSignal,
  ): Promise<{ options: readonly NativeAgentConfigOption[]; link?: NativeAgentConnection }> {
    if (record.nativeId === undefined || this.paper !== undefined) {
      const scope = this.paper === undefined ? record.summary : { ...record.summary, project: this.paper.catalogProject }
      const options = await this.catalog.get(scope, driver, signal)
      signal.throwIfAborted()
      return { options }
    }
    const link = await this.connectMain(record, driver, slot, signal)
    if (signal.aborted) await link.close()
    signal.throwIfAborted()
    slot.link = link
    return { link, options: link.configuration?.() ?? [] }
  }

  private async connectMain(
    record: ReturnType<NativeAgentStore['read']>, driver: NativeAgentDriver, slot: Slot, signal: AbortSignal,
  ): Promise<NativeAgentConnection> {
    const directory = this.tempDirectories.forSession(record.summary.conversationId)
    if (slot.link !== undefined && slot.tempDirectory === directory) return slot.link
    const previous = slot.link
    if (previous !== undefined) {
      slot.link = undefined
      await previous.close()
    }
    signal.throwIfAborted()
    const link = await driver.connect(record.summary, record.nativeId, signal, undefined, directory)
    slot.tempDirectory = directory
    return link
  }

  private async withConfiguration<T>(id: NativeAgentConversationId,
    operation: (record: ReturnType<NativeAgentStore['read']>, driver: NativeAgentDriver, slot: Slot, signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    if (this.disposed) throw new NativeAgentFailure('DISABLED')
    const record = this.store.read(id)
    const driver = this.drivers[record.summary.providerId]
    if (driver === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
    let slot = this.slots.get(id)
    if (slot?.run !== undefined || slot?.closing !== undefined || slot?.configuring !== undefined) throw new NativeAgentFailure('BUSY', true)
    if (slot === undefined) {
      if (this.slots.size >= MAX_LIVE) {
        await this.evictOldest()
        return this.withConfiguration(id, operation)
      }
      slot = this.newSlot(record.summary)
      this.slots.set(id, slot)
    }
    clearTimeout(slot.idleTimer)
    const captured = slot
    const abort = new AbortController()
    const work = operation(record, driver, captured, abort.signal).finally(() => {
      delete captured.configuring
      this.setIdle(id, captured)
    })
    captured.configuring = { abort, work }
    return work
  }

  /**
   * Abandon a local draft and cancel its metadata probe.
   * @param id The draft conversation ID.
   */
  async discardDraft(id: NativeAgentConversationId): Promise<void> {
    if (this.disposed) throw new NativeAgentFailure('DISABLED')
    this.store.discardDraft(id)
    const slot = this.slots.get(id)
    if (slot === undefined) return
    const configuring = slot.configuring
    configuring?.abort.abort()
    await configuring?.work.catch(() => undefined)
    await this.drop(id, slot)
  }

  /**
   * Remove a local conversation after closing its idle connection.
   * @param id The conversation to forget.
   */
  async forget(id: NativeAgentConversationId): Promise<void> {
    const slot = this.slots.get(id)
    if (slot?.configuring !== undefined) throw new NativeAgentFailure('BUSY', true)
    this.store.forget(id)
    if (slot !== undefined) await this.drop(id, slot)
    await this.tempDirectories.remove(id)
  }

  /** @returns Whether a native turn is starting, executing, or waiting for user action. */
  active(): boolean { return [...this.slots.values()].some(slot => slot.run !== undefined) }

  /** Release all owned provider resources before closing the display database. */
  async close(): Promise<void> {
    this.disposed = true
    this.catalogLifetime.abort()
    const work = [...this.slots].map(async ([id, slot]) => {
      const run = slot.run
      const configuring = slot.configuring
      try {
        if (run !== undefined) {
          this.cancel(id, run.turnId)
          await run.revokePaperTools?.().catch(() => undefined)
        }
        configuring?.abort.abort()
      } finally {
        await this.drop(id, slot)
        await run?.work
        await configuring?.work
      }
    })
    try {
      await Promise.allSettled([this.history.close(), this.logins.close(),
        this.paper === undefined ? this.catalog.close() : undefined, ...work])
    } finally {
      await this.tempDirectories.close()
      this.store.close()
    }
  }

  private async run(
    record: ReturnType<NativeAgentStore['read']>, slot: Slot, run: Run,
    driver: NativeAgentDriver, text: string, paperInput?: NativePaperInput, images?: readonly NativeSelectedImage[],
  ): Promise<void> {
    const id = record.summary.conversationId
    let reason: NativeAgentStopReason = 'failed'
    const timeout = this.paper === undefined ? undefined : setTimeout(() => {
      this.store.write(id, run.turnId, { type: 'error', ...new NativeAgentFailure('TIMEOUT', true).result })
      this.cancel(id, run.turnId)
    }, MAX_PAPER_TURN_MS).unref()
    let round: NativeAgentPaperRound | undefined
    let ownedLink: NativeAgentConnection | undefined
    const paperProcesses = new Set<Pick<NativeAgentConnection, 'close'>>()
    try {
      round = await this.paper?.prepare(record.summary, run.turnId, text, run.abort.signal, paperInput)
      if (round !== undefined) {
        run.revokePaperTools = round.revoke.bind(round)
        run.redact.add(round.connection.mcp.authorization)
        run.redact.add(round.connection.mcp.authorization.replace(/^Bearer /u, ''))
        run.redact.add(round.connection.mcp.url)
      }
      run.abort.signal.throwIfAborted()
      const summary = round === undefined ? record.summary : { ...record.summary, project: { ...record.summary.project, cwd: round.cwd } }
      const connection: NativePaperConnection | undefined = round === undefined ? undefined : {
        ...round.connection, registerProcess: (owned) => { paperProcesses.add(owned) },
      }
      const link = round === undefined
        ? await this.connectMain(record, driver, slot, run.abort.signal)
        : await driver.connect(summary, record.nativeId, run.abort.signal, connection)
      ownedLink = link
      slot.link = link
      run.abort.signal.throwIfAborted()
      if (images !== undefined && link.capabilities.images !== true) throw new NativeAgentFailure('ATTACHMENT_UNSUPPORTED')
      if (link.privateKey !== undefined) run.redact.add(link.privateKey)
      if (round === undefined) this.store.bind(id, link.id, link.capabilities)
      let options = link.configuration?.()
      const choices = this.store.draftSettings(id)
      const modelKey = options?.find(option => option.category === 'model')?.key
      choices.sort((left, right) => Number(right.key === modelKey) - Number(left.key === modelKey))
      for (const { key, value } of choices) {
        if (effectiveValue(options, key) === value) continue
        const { choice } = requireChoice(options, key, value)
        if (choice?.dangerous === true && !this.store.confirmedModes(record.summary.providerId)) throw new NativeAgentFailure('POLICY_DENIED')
        if (link.configure === undefined) throw new NativeAgentFailure('UNSUPPORTED')
        options = await link.configure(key, value, run.abort.signal)
        run.abort.signal.throwIfAborted()
        if (effectiveValue(options, key) !== value) throw new NativeAgentFailure('PROTOCOL', true)
      }
      if (round !== undefined) {
        const deadline = AbortSignal.any([run.abort.signal, AbortSignal.timeout(3_000)])
        await this.waitForPaperTools(round.catalog, deadline)
        this.store.bind(id, link.id, link.capabilities)
      }
      const model = options?.find(option => option.category === 'model')
      const retainedModel = record.summary.providerId === 'claude-code' ? choices.find(choice => choice.key === model?.key) : undefined
      const selectedModel = model?.options?.find(choice => choice.id === (retainedModel?.value ?? model.currentValue))
      const planMode = options?.some(option => option.category === 'mode' && option.currentValue === 'plan') === true
      const retainedChoice = retainedModel === undefined ? [] : [retainedModel]
      this.store.write(id, run.turnId, { type: 'turn.state', phase: 'running' })
      if (options !== undefined && options.length > 0) {
        this.store.write(id, undefined, { type: 'config.changed', options: optionsWithDraft(options, retainedChoice) })
      }
      reason = await link.prompt({
        text: round?.text ?? text,
        ...(images === undefined ? {} : { images }),
        bindNativeTurn: (nativeTurnId) => {
          if (slot.run === run && !run.abort.signal.aborted) this.store.bindNativeTurn(id, run.turnId, nativeTurnId)
        },
        emit: (event) => {
          if (slot.run !== run || run.abort.signal.aborted) return
          const projected = event.type === 'config.changed' && retainedModel !== undefined
            ? { ...event, options: optionsWithDraft(event.options, retainedChoice) }
            : event.type === 'usage.updated' && event.actualModel !== undefined && selectedModel !== undefined
              ? { ...event, selectedModel: { id: selectedModel.id, label: selectedModel.label,
                ...(selectedModel.id === 'default' && selectedModel.description !== undefined ? { defaultLabel: selectedModel.description } : {}),
                ...(planMode ? { planMode: true } : {}),
              } } : event
          const safe = run.redact.event(projected)
          if (safe !== undefined) this.store.write(id, run.turnId, safe)
        },
        permission: (request, timeoutMs) => this.askPermission(id, slot, run, request, timeoutMs),
        input: (request, timeoutMs) => this.askInput(id, slot, run, request, timeoutMs),
      })
      if (this.paper === undefined && choices.length > 0 && (reason === 'completed' || reason === 'limitReached')) {
        this.store.clearDraftSettings(id, retainedModel?.key)
      }
    } catch (error) {
      const link = slot.link
      slot.link = undefined
      if (round === undefined) await link?.close().catch(() => undefined)
      if (!run.abort.signal.aborted) {
        const failure = error instanceof NativeAgentFailure ? error : new NativeAgentFailure('PROCESS_EXIT', true)
        this.store.write(id, run.turnId, { type: 'error', ...failure.result })
      }
    } finally {
      clearTimeout(timeout)
      clearTimeout(run.cancelTimer)
      try {
        this.resolvePending(id, run)
        if (round !== undefined) {
          slot.link = undefined
          const result = await this.finishPaperRound(round, ownedLink, paperProcesses, reason === 'completed', run, () => {
            this.store.write(id, run.turnId, { type: 'turn.state', phase: 'finalizing' })
          })
          if (result !== undefined) {
            // A completed answer is still usable when the manuscript copy needs attention.
            if (result.status === 'refused' && (paperInput?.editRequested === true || paperInput?.reviewAfter === true)) {
              reason = 'failed'
            }
            this.store.write(id, run.turnId, { type: 'sidebar.result', result })
          }
        }
        this.store.write(id, run.turnId, {
          type: 'turn.ended', reason: run.abort.signal.aborted ? 'stopped' : reason,
          durationMs: Date.now() - run.startedAt,
          ...(run.abort.signal.aborted && slot.link === undefined ? { forced: true } : {}),
        })
      } finally {
        slot.run = undefined
        this.setIdle(id, slot)
      }
    }
  }

  private async waitForPaperTools(catalog: Promise<void>, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted()
    const cancelled = Promise.withResolvers<void>()
    const abort = () => { cancelled.reject(new NativeAgentFailure('TIMEOUT', true)) }
    signal.addEventListener('abort', abort, { once: true })
    try { await Promise.race([catalog, cancelled.promise]) }
    finally { signal.removeEventListener('abort', abort) }
  }

  private async finishPaperRound(round: NativeAgentPaperRound, link: NativeAgentConnection | undefined,
    paperProcesses: ReadonlySet<Pick<NativeAgentConnection, 'close'>>, completed: boolean,
    run: Run, publishFinalizing: () => void): Promise<NativeAgentSidebarResult | undefined> {
    let reaped = false
    try {
      const revoked = await round.revoke().then(() => true, () => false)
      const closed = await Promise.resolve().then(() => link?.close()).then(() => true, () => false)
      // The protocol's close can finish before a registered process group exits.
      const exits = await Promise.allSettled([...paperProcesses].map(owned => Promise.resolve().then(() => owned.close())))
      if (!closed || exits.some(exit => exit.status === 'rejected')) return { status: 'refused', reason: 'reap_unverified' }
      const processes = await round.seal?.() ?? []
      if (processes.length > 0) {
        console.warn('PaperStation: manuscript copy is still in use', processes)
        return { status: 'refused', reason: 'reap_unverified' }
      }
      reaped = true
      if (!revoked) return { status: 'refused', reason: 'reap_unverified' }
      if (completed && !run.abort.signal.aborted) {
        run.finalizing = true
        publishFinalizing()
        return await round.finish()
      }
      return undefined
    } catch {
      return { status: 'refused', reason: reaped ? 'copy_invalid' : 'reap_unverified' }
    } finally {
      await round.dispose(reaped).catch(() => undefined)
    }
  }

  private askPermission(
    id: NativeAgentConversationId, slot: Slot, run: Run, request: Parameters<NativeAgentTurnInput['permission']>[0], timeoutMs?: number,
  ): Promise<string | undefined> {
    if (slot.run !== run || run.abort.signal.aborted || run.pending.size >= MAX_PENDING) return Promise.resolve(undefined)
    const requestId = randomUUID() as NativeAgentInteractionId
    const event = {
      type: 'permission.requested', requestId, ...request, title: run.redact.text(request.title),
      ...(request.description === undefined ? {} : { description: run.redact.text(request.description) }),
      ...(request.planText === undefined ? {} : { planText: run.redact.text(request.planText) }),
    } as const
    this.store.write(id, run.turnId, event)
    const pending = Promise.withResolvers<string | undefined>()
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => {
      if (!run.pending.delete(requestId)) return
      pending.resolve(undefined)
      this.store.write(id, run.turnId, { type: 'interaction.resolved', requestId, result: 'expired' })
      this.writeWaitingPhase(id, run)
    }, timeoutMs).unref()
    run.pending.set(requestId, { kind: 'permission', event, resolve: pending.resolve, ...(timer === undefined ? {} : { timer }) })
    this.writeWaitingPhase(id, run)
    return pending.promise
  }

  private askInput(
    id: NativeAgentConversationId, slot: Slot, run: Run, request: InputRequest, timeoutMs = INPUT_TIMEOUT_MS,
  ): Promise<NativeAgentAnswer | undefined> {
    if (slot.run !== run || run.abort.signal.aborted || run.pending.size >= MAX_PENDING) return Promise.resolve(undefined)
    const requestId = randomUUID() as NativeAgentInteractionId
    const event = { type: 'input.requested', requestId, ...request, message: run.redact.text(request.message) } as const
    this.store.write(id, run.turnId, event)
    const pending = Promise.withResolvers<NativeAgentAnswer | undefined>()
    const timer = setTimeout(() => {
      if (run.pending.has(requestId)) this.respondInput(id, requestId, null)
    }, Math.max(0, Math.min(timeoutMs, INPUT_TIMEOUT_MS))).unref()
    run.pending.set(requestId, { kind: 'input', event, resolve: pending.resolve, timer })
    this.writeWaitingPhase(id, run)
    return pending.promise
  }

  private writeWaitingPhase(id: NativeAgentConversationId, run: Run): void {
    const outstanding = run.pending.values().next().value
    const phase = outstanding?.kind === 'permission' ? 'awaitingPermission' : outstanding?.kind === 'input' ? 'awaitingInput' : 'running'
    this.store.write(id, run.turnId, { type: 'turn.state', phase })
  }

  private resolvePending(id: NativeAgentConversationId, run: Run): void {
    for (const [requestId, pending] of run.pending) {
      clearTimeout(pending.timer)
      pending.resolve(undefined)
      this.store.write(id, run.turnId, { type: 'interaction.resolved', requestId, result: 'cancelled' })
    }
    run.pending.clear()
  }

  private drop(id: NativeAgentConversationId, slot: Slot): Promise<void> {
    if (slot.closing !== undefined) return slot.closing
    clearTimeout(slot.idleTimer)
    const link = slot.link
    slot.closing = (link === undefined ? Promise.resolve() : link.close()).finally(() => {
      if (this.slots.get(id) === slot) this.slots.delete(id)
    })
    return slot.closing
  }

  private setIdle(id: NativeAgentConversationId, slot: Slot): void {
    slot.lastUsed = Date.now()
    if (this.slots.get(id) !== slot || slot.closing !== undefined) return
    if (slot.invalidateOnExit) {
      void this.drop(id, slot).catch(() => undefined)
      return
    }
    slot.idleTimer = setTimeout(() => { void this.drop(id, slot).catch(() => undefined) }, IDLE_MS)
    slot.idleTimer.unref()
  }

  private evictOldest(): Promise<void> {
    const idle = [...this.slots].filter(([, item]) =>
      item.run === undefined && item.closing === undefined && item.configuring === undefined)
    const oldest = idle.sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0]
    if (oldest === undefined) throw new NativeAgentFailure('BUSY', true)
    return this.drop(oldest[0], oldest[1])
  }

  private newSlot(conversation: NativeAgentConversation): Slot {
    return {
      providerId: conversation.providerId, authMode: conversation.authMode,
      run: undefined, link: undefined, idleTimer: undefined, lastUsed: Date.now(),
    }
  }
}
