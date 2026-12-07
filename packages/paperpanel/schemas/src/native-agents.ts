/** The Desktop-only PaperStation Agent bridge uses these serializable values. */

export type NativeAgentProvider = 'claude-code' | 'codex' | 'codebuddy'
export type NativeAgentAuthMode = 'native' | 'apiKey'
export type NativeAgentRegion = 'global' | 'china' | 'ioa'

declare const idBrand: unique symbol
type Id<T extends string> = string & { readonly [idBrand]: T }

export type NativeAgentConversationId = Id<'conversation'>
export type NativeAgentProjectId = Id<'project'>
export type NativeAgentTurnId = Id<'turn'>
export type NativeAgentInteractionId = Id<'interaction'>

export type NativeAgentErrorCode =
  | 'DISABLED' | 'INVALID_REQUEST' | 'NOT_INSTALLED' | 'INCOMPATIBLE' | 'UNSUPPORTED'
  | 'AUTH_REQUIRED' | 'AUTH_UNKNOWN' | 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'CONTEXT_LIMIT'
  | 'POLICY_DENIED' | 'PAPER_SOURCE_CHANGED' | 'PAPER_DRAFT_CHANGED' | 'PAPER_DRAFT_PINNED' | 'PAPER_SOURCE_UNAVAILABLE'
  | 'WORKSPACE_UNAVAILABLE' | 'SESSION_UNAVAILABLE' | 'ATTACHMENT_UNSUPPORTED'
  | 'BUSY' | 'IO_FAILURE' | 'PROTOCOL' | 'PROCESS_EXIT' | 'TIMEOUT' | 'UNKNOWN'

export interface NativeAgentError {
  readonly code: NativeAgentErrorCode
  readonly messageKey: string
  readonly retryable: boolean
  readonly exitCode?: number
  readonly retryAt?: number
  readonly attempt?: number
}

export interface NativeAgentCapabilities {
  readonly images?: boolean
  readonly historyList?: boolean
  readonly historyLoad?: boolean
  readonly fork?: boolean
  readonly form?: boolean
  readonly configuration?: boolean
}

export interface NativeAgentProviderStatus {
  readonly providerId: NativeAgentProvider
  readonly name: string
  readonly state: 'notInstalled' | 'checking' | 'authRequired' | 'authUnknown' | 'ready' | 'incompatible' | 'versionCheckFailed'
  readonly version?: string
  readonly requiredVersion?: string
  readonly repeatedVersionFailure?: true
  readonly apiKeyConfigured?: boolean
  readonly authMethods: readonly { readonly id: string; readonly label: string; readonly kind: 'browser' | 'terminal' | 'apiKey' }[]
  readonly capabilities: NativeAgentCapabilities
}

export interface NativeAgentProject {
  readonly id: NativeAgentProjectId
  readonly cwd: string
  /** The dsh workspace when opening or picking a directory registered as a Project. */
  readonly workspaceId?: string
}

export interface NativeAgentWorkspaceKindEntry {
  readonly workspaceId: string
  readonly kind: 'paper' | 'default' | 'project'
}

export type NativeAgentTurnPhase = 'starting' | 'running' | 'awaitingPermission' | 'awaitingInput' | 'stopping' | 'finalizing'
export type NativeAgentStopReason = 'completed' | 'stopped' | 'refused' | 'limitReached' | 'failed' | 'unknown'

export interface NativeAgentConversation {
  readonly legacySessionId?: string
  readonly legacyReplayThrough?: number
  readonly conversationId: NativeAgentConversationId
  readonly project: NativeAgentProject
  readonly providerId: NativeAgentProvider
  readonly authMode: NativeAgentAuthMode
  readonly title: string
  readonly updatedAt: number
  readonly capabilities: NativeAgentCapabilities
  readonly activeTurn?: { readonly id: NativeAgentTurnId; readonly phase: NativeAgentTurnPhase }
}

/** Rows in the Code Agent workspace tree. A null workspace ID belongs in the ungrouped section. */
export type NativeAgentWorkspaceConversation =
  | { readonly kind: 'native'; readonly workspaceId: string | null; readonly conversation: NativeAgentConversation }
  | {
      readonly kind: 'legacy'
      readonly workspaceId: string | null
      readonly sessionId: string
      readonly providerId: NativeAgentProvider
      /** Stored logs without a cwd must be read without retaining a dsh Session. */
      readonly storedWithoutDirectory?: true
      readonly title: string
      readonly updatedAt: number
    }
  | {
      readonly kind: 'dsh'
      readonly workspaceId: string | null
      readonly sessionId: string
      readonly title: string
      readonly updatedAt: number
    }

/** User-facing content available from a stored legacy Chat, without opening the original project. */
export interface NativeAgentLegacyMessage {
  readonly seq: number
  readonly role: 'user' | 'assistant'
  readonly text: string
  readonly attachments: readonly string[]
}

/** A read-only view of an indexed legacy Chat. */
export interface NativeAgentLegacyHistory {
  readonly model: string
  readonly messages: readonly NativeAgentLegacyMessage[]
  readonly replay?: readonly NativeAgentEventEnvelope[]
  readonly older?: NativeAgentLegacyCursor
}

/** An exclusive sequence bound in the same stored log revision. */
export interface NativeAgentLegacyCursor {
  readonly before: number
  readonly revision: string
}

/** The local Code Agent list defaults to active conversations. */
export type NativeAgentArchiveFilter = 'active' | 'archived' | 'all'

/** Identifies a Code Agent row without a provider session ID or a filesystem path. */
export type NativeAgentConversationRef =
  | { readonly kind: 'native'; readonly conversationId: NativeAgentConversationId }
  | { readonly kind: 'legacy' | 'dsh'; readonly sessionId: string }

/** One local search hit with its tree row and a short matching passage. */
export interface NativeAgentConversationSearchHit {
  readonly row: NativeAgentWorkspaceConversation
  readonly match: 'title' | 'message'
  readonly excerpt: string
  /** Half-open UTF-16 ranges into excerpt, in source order. */
  readonly ranges: readonly (readonly [start: number, end: number])[]
  readonly archived: boolean
  readonly updatedAt: number
}

export interface NativeAgentHistoryEntry {
  readonly id: string
  readonly title: string
  readonly cwd: string
  readonly origin: 'terminal' | 'paperstation' | 'other' | 'unknown'
  readonly updatedAt: number
  readonly messageCount?: number
  readonly externalBusy?: boolean
}

export type NativeAgentToolContent =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'diff'; readonly path: string; readonly oldText?: string; readonly newText?: string; readonly patch?: string }
  | { readonly type: 'terminalExcerpt'; readonly text: string; readonly truncated?: boolean }
  | { readonly type: 'link'; readonly uri: string; readonly title?: string }
  | { readonly type: 'unavailable' }

/** User actions on a tool approval, independent of the provider's wire option IDs.
 * Both denial actions send the selected refusal to the CLI. Only stopTurn interrupts the turn from the Host.
 */
export type NativeAgentApprovalAction = 'allowOnce' | 'allowAlways' | 'denyAndContinue' | 'denyAndStop' | 'stopTurn'

/** User choices on a plan transition, with the provider option ID retained for the response. */
export type NativeAgentPlanAction = 'keepPlanning' | 'startAsk' | 'startAutoAcceptEdits' | 'startAutoMode'

export type NativeAgentPermissionOption = {
  readonly id: string
  readonly label: string
  readonly kind: 'allow_once' | 'allow_always' | 'reject_once' | 'reject_always' | 'other'
  readonly scope?: 'once' | 'turn' | 'session' | 'project' | 'persistent'
  readonly dangerous?: boolean
  /** Absent on plan transitions, non-offered permissions and earlier journal records. */
  readonly action?: NativeAgentApprovalAction
  /** Absent for unrecognized plan choices and earlier journal records. */
  readonly planAction?: NativeAgentPlanAction
}

export type NativeAgentInputField = {
  readonly id: string
  readonly type: 'single' | 'multi' | 'text' | 'boolean' | 'number'
  readonly label: string
  readonly description?: string
  readonly required?: boolean
  readonly options?: readonly { readonly id: string; readonly label: string; readonly description?: string }[]
  readonly allowOther?: boolean
  readonly secret?: boolean
  readonly minimum?: number
  readonly maximum?: number
  readonly integer?: boolean
  readonly minLength?: number
  readonly maxLength?: number
  readonly minItems?: number
  readonly maxItems?: number
}

export type NativeAgentAnswer = Readonly<Record<string, string | number | boolean | readonly string[]>>

export type NativeAgentConfigOption = {
  readonly key: string
  readonly category: string
  readonly label: string
  readonly currentValue: string | boolean
  readonly pendingValue?: string | boolean
  /** An advertised default for the selected model. Older providers and caches may omit it. */
  readonly defaultValue?: string
  readonly options?: readonly {
    readonly id: string
    readonly label: string
    readonly description?: string
    readonly dangerous?: boolean
    /** A model choice's advertised effort default, if the catalog lists one. */
    readonly defaultEffort?: string
  }[]
  readonly readOnly?: boolean
}

/** The editable Codex permission choices sent by the Host and checked by client locale tests. */
export const nativeCodexPermissionGroups = [
  {
    key: 'sandbox', category: 'sandbox', label: 'Sandbox',
    options: [
      { id: 'readOnly', label: 'Read only' },
      { id: 'workspaceWrite', label: 'Workspace write' },
      { id: 'dangerFullAccess', label: 'Full access', dangerous: true },
    ],
  },
  {
    key: 'approvalPolicy', category: 'approval', label: 'Approval',
    options: [
      { id: 'untrusted', label: 'Untrusted commands' },
      { id: 'on-request', label: 'On request' },
      { id: 'never', label: 'Never', dangerous: true },
    ],
  },
] as const satisfies readonly Pick<NativeAgentConfigOption, 'key' | 'category' | 'label' | 'options'>[]

export type NativeAgentInteraction =
  | { readonly type: 'permission.requested'; readonly requestId: NativeAgentInteractionId;
      readonly toolId: string; readonly title: string; readonly description?: string; readonly planText?: string;
      readonly risk?: 'outsideSandbox' | 'network'; readonly options: readonly NativeAgentPermissionOption[] }
  | { readonly type: 'input.requested'; readonly requestId: NativeAgentInteractionId; readonly toolId?: string;
      readonly message: string; readonly fields: readonly NativeAgentInputField[] }

export type NativeAgentSidebarAction =
  | { readonly kind: 'decision'; readonly id: string; readonly issueId: string; readonly decision: 'resolved' | 'no_change_needed'; readonly reason: string }
  | { readonly kind: 'review'; readonly id: string; readonly scope: { readonly kind: 'whole' }
      | { readonly kind: 'issues'; readonly issue_ids: readonly string[] }
      | { readonly kind: 'sections'; readonly section_ids: readonly string[] }; readonly reason: string }

export type NativeAgentSidebarActionState =
  | { readonly actionId: string; readonly status: 'applied' | 'dismissed' }
  | { readonly actionId: string; readonly status: 'started'; readonly revisionId: string; readonly runId: string }

export interface NativeAgentSidebarReviewChoice {
  readonly revisionId: string
  readonly provider: string
  readonly model: string
  readonly tier: 'express' | 'quick' | 'deep'
  readonly draftChoice?: { readonly revisionId: string; readonly baseRevisionId: string; readonly draftSeq: number }
}

export type NativeAgentSidebarConfirmation = NativeAgentSidebarActionState
  | { readonly status: 'needs_choice' | 'stale' | 'unconfirmed' | 'failed' }

export interface PaperNativeDraftIdentity {
  readonly revisionId: string
  readonly draftSeq: number
}

export interface PaperNativeReviewCardProps {
  readonly action: Extract<NativeAgentSidebarAction, { kind: 'review' }>
  readonly state: NativeAgentSidebarActionState | undefined
  readonly confirm: (choice: NativeAgentSidebarReviewChoice) => Promise<NativeAgentSidebarConfirmation>
  readonly dismiss: () => Promise<void>
}

/** Parent callbacks for the optional native assistant wrapper of the paper sidebar. */
export interface PaperNativeSidebarSlot<Node> {
  readonly kind: 'hoc'
  readonly scope: 'root'
  readonly owner: {
    readonly paperId: string
    readonly visible: boolean
    readonly blocked: 'different_revision' | 'source_unavailable' | undefined
    readonly apiModel?: string | undefined
    readonly draftReturn?: { readonly version: number; readonly pinned: boolean; readonly go: () => void } | undefined
    readonly composerInput?: { readonly text: string; readonly onChange: (text: string) => void } | undefined
    readonly request: { readonly seq: number; readonly text: string; readonly issueIds: readonly string[]; readonly send: boolean } | undefined
    readonly prepareDraft: () => Promise<PaperNativeDraftIdentity | undefined>
    readonly changed: () => void
    readonly onProvider: (provider: NativeAgentProvider | undefined, icon?: Node) => void
    readonly checkOriginal: () => void
    /** What the agent is doing: the narrow paper page's drawer opens itself on `waiting` and marks its switch. */
    readonly onActivity?: ((activity: 'idle' | 'running' | 'waiting') => void) | undefined
    readonly renderCard: (cardId: string) => Node
    readonly renderReview: (props: PaperNativeReviewCardProps) => Node
  }
}

export interface NativeAgentSidebarProcess {
  readonly pid: number
  readonly name: string
}

export type NativeAgentSidebarResult =
  | { readonly status: 'proposed'; readonly cardIds: readonly string[]; readonly skipped: number;
      readonly skippedReasons?: readonly string[]; readonly actions: readonly NativeAgentSidebarAction[];
      /** Present for completed edit requests with no cards or skipped changes. Older results omit it. */
      readonly retryEdit?: { readonly issueIds: readonly string[]; readonly reviewAfter?: true } }
  | { readonly status: 'refused'; readonly reason: 'original_changed' | 'stale_draft' | 'unsupported_change' | 'copy_invalid' }
  | { readonly status: 'refused'; readonly reason: 'reap_unverified'; readonly processes?: readonly NativeAgentSidebarProcess[] }

export type NativeAgentEvent = NativeAgentInteraction
  | { readonly type: 'turn.started'; readonly messageId: string; readonly source: 'local' | 'replay'; readonly attachments?: readonly string[] }
  | { readonly type: 'turn.state'; readonly phase: NativeAgentTurnPhase }
  | { readonly type: 'turn.ended'; readonly reason: NativeAgentStopReason; readonly durationMs?: number; readonly forced?: boolean }
  | { readonly type: 'message.delta' | 'message.final'; readonly messageId: string; readonly blockId: string;
      readonly role: 'user' | 'assistant' | 'thought'; readonly text: string; readonly durationMs?: number }
  | { readonly type: 'tool.upsert'; readonly toolId: string; readonly parentToolId?: string;
      readonly kind?: 'read' | 'edit' | 'delete' | 'move' | 'search' | 'execute' | 'think' | 'fetch' | 'other';
      readonly title?: string; readonly status?: 'pending' | 'inProgress' | 'completed' | 'failed' | 'cancelled';
      readonly locations?: readonly { readonly path: string; readonly line?: number }[];
      readonly command?: string; readonly exitCode?: number; readonly durationMs?: number;
      readonly content?: readonly NativeAgentToolContent[] }
  | { readonly type: 'tool.outputDelta'; readonly toolId: string; readonly stream?: 'stdout' | 'stderr';
      readonly offset: number; readonly text: string; readonly truncated?: boolean }
  | { readonly type: 'plan.changed'; readonly planId: string; readonly explanation?: string;
      readonly entries: readonly { readonly id: string; readonly text: string; readonly status: 'pending' | 'inProgress' | 'completed'; readonly priority?: string }[] }
  | { readonly type: 'commands.changed'; readonly commands: readonly { readonly name: string; readonly description: string;
      readonly argumentHint?: string; readonly requiresArguments?: boolean; readonly origin?: 'builtIn' | 'user' }[] }
  | { readonly type: 'config.changed'; readonly options: readonly NativeAgentConfigOption[] }
  | { readonly type: 'interaction.resolved'; readonly requestId: NativeAgentInteractionId;
      readonly result: 'allowed' | 'denied' | 'answered' | 'cancelled' | 'expired' }
  | { readonly type: 'usage.updated'; readonly scope: 'turn' | 'session' | 'context'; readonly input?: number;
      readonly cachedInput?: number; readonly output?: number; readonly reasoning?: number; readonly used?: number;
      readonly limit?: number; readonly cost?: number; readonly currency?: string; readonly durationMs?: number;
      /** The model that the provider reports produced this usage. Older events may omit it. */
      readonly actualModel?: string
      /** The model choice and permission mode when this turn was sent. */
      readonly selectedModel?: { readonly id: string; readonly label: string; readonly defaultLabel?: string; readonly planMode?: boolean } }
  | { readonly type: 'quota.updated'; readonly limits: readonly { readonly id: string; readonly displayName: string;
      readonly usedPercent: number; readonly windowDurationMins?: number; readonly resetsAt?: number }[] }
  | { readonly type: 'session.changed'; readonly title?: string; readonly capabilities?: NativeAgentCapabilities }
  | { readonly type: 'sidebar.result'; readonly result: NativeAgentSidebarResult }
  | { readonly type: 'sidebar.action'; readonly state: NativeAgentSidebarActionState }
  | ({ readonly type: 'error' } & NativeAgentError)

export interface NativeAgentEventEnvelope {
  readonly schemaVersion: 1
  readonly conversationId: NativeAgentConversationId
  readonly seq: number
  readonly at: number
  readonly turnId?: NativeAgentTurnId
  readonly event: NativeAgentEvent
}

export interface NativeAgentEventPage {
  readonly events: readonly NativeAgentEventEnvelope[]
  readonly watermark: number
  readonly nextCursor: number | null
  readonly reset?: boolean
}

type ProjectArgs = { readonly projectId?: NativeAgentProjectId }
type ProviderArgs = { readonly providerId: NativeAgentProvider }
type ConversationArgs = { readonly conversationId: NativeAgentConversationId }
type ProviderProfileArgs = ProviderArgs & { readonly authMode?: NativeAgentAuthMode }
type InteractionArgs = ConversationArgs & { readonly requestId: NativeAgentInteractionId }
type Operation<Request, Response> = { readonly args: Request; readonly value: Response }

interface NativeAgentStandardOperations {
  readonly 'providers.probe': Operation<ProviderProfileArgs & {
    readonly refresh?: boolean
    readonly retryVersion?: boolean
  }, NativeAgentProviderStatus>
  readonly 'providers.beginLogin': Operation<ProviderProfileArgs & { readonly methodId: string }, { readonly loginId: string }>
  readonly 'providers.cancelLogin': Operation<ProviderArgs & { readonly loginId: string }, null>
  readonly 'providers.setApiKey': Operation<ProviderArgs & { readonly key: string; readonly region?: NativeAgentRegion }, { readonly configured: boolean }>
  readonly 'providers.clearApiKey': Operation<ProviderArgs, { readonly configured: boolean }>
  readonly 'workspaces.classify': Operation<{ readonly workspaceIds: readonly string[] }, readonly NativeAgentWorkspaceKindEntry[]>
  readonly 'models.create': Operation<{ readonly workspaceId: string; readonly sessionId: string }, { readonly sessionId: string }>
  readonly 'projects.open': Operation<{ readonly workspaceId: string }, NativeAgentProject>
  readonly 'projects.pick': Operation<Record<string, never>, NativeAgentProject | null>
  readonly 'conversations.list': Operation<ProjectArgs, readonly NativeAgentConversation[]>
  readonly 'conversations.listByWorkspace': Operation<{
    readonly workspaceId?: string | null
    readonly waitForLegacy?: boolean
    readonly archive?: NativeAgentArchiveFilter
  }, readonly NativeAgentWorkspaceConversation[]>
  /** Literal text search, up to 120 UTF-16 code units. Defaults to all archive states and returns at most 20 rows. */
  readonly 'conversations.search': Operation<{
    readonly query: string
    readonly workspaceId?: string | null
    readonly archive?: NativeAgentArchiveFilter
  }, readonly NativeAgentConversationSearchHit[]>
  /** Set the local list's archive state without opening or modifying the native provider session. */
  readonly 'conversations.setArchived': Operation<NativeAgentConversationRef & { readonly archived: boolean }, null>
  readonly 'history.preview': Operation<ProjectArgs & ProviderProfileArgs,
    { readonly hasTerminal: boolean }>
  readonly 'history.list': Operation<ProjectArgs & ProviderProfileArgs & { readonly cursor?: string },
    { readonly entries: readonly NativeAgentHistoryEntry[]; readonly nextCursor: string | null; readonly available: boolean }>
  readonly 'conversations.create': Operation<ProjectArgs & ProviderProfileArgs & { readonly clientRequestId: string }, NativeAgentConversation>
  readonly 'openHistory': Operation<ProjectArgs & ProviderProfileArgs & { readonly historyId: string; readonly clientRequestId: string }, NativeAgentConversation>
  /** Read the visible transcript of an indexed legacy Chat that has no saved directory. */
  readonly 'legacy.read': Operation<{
    readonly sessionId: string; readonly older?: NativeAgentLegacyCursor; readonly binding?: NativeAgentConversationId
  }, NativeAgentLegacyHistory>
  readonly 'continueLegacy': Operation<{ readonly sessionId: string; readonly clientRequestId: string }, NativeAgentConversation>
  readonly 'fork': Operation<ConversationArgs & { readonly clientRequestId: string }, NativeAgentConversation>
  readonly 'forget': Operation<ConversationArgs, null>
  readonly 'conversations.discard': Operation<ConversationArgs, null>
  readonly 'conversations.read': Operation<ConversationArgs,
    { readonly conversation: NativeAgentConversation; readonly pending: readonly NativeAgentInteraction[]; readonly watermark: number }>
  readonly 'readEvents': Operation<ConversationArgs & { readonly afterSeq: number; readonly limit?: number }, NativeAgentEventPage>
  readonly 'prompt': Operation<ConversationArgs & { readonly clientRequestId: string; readonly text: string;
    readonly attachmentReceipts?: readonly string[] }, { readonly accepted: true; readonly turnId: NativeAgentTurnId }>
  readonly 'cancel': Operation<ConversationArgs & { readonly turnId: NativeAgentTurnId }, null>
  readonly 'draftConfig.warm': Operation<Record<string, never>, null>
  readonly 'draftConfig.catalog': Operation<(ConversationArgs | ProjectArgs & ProviderProfileArgs) & {
    readonly exact?: boolean
    readonly revalidate?: 'check' | 'refresh'
  }, {
    readonly options: readonly NativeAgentConfigOption[]
    readonly exact: boolean
  } | null>
  readonly 'prepareConfig': Operation<ConversationArgs, readonly NativeAgentConfigOption[]>
  readonly 'setConfig': Operation<ConversationArgs & {
    readonly key: string; readonly value: string | boolean; readonly confirmed?: boolean
  }, null>
  readonly 'respondPermission': Operation<InteractionArgs & { readonly optionId: string; readonly confirmed?: boolean }, null>
  readonly 'respondInput': Operation<InteractionArgs & { readonly answer: NativeAgentAnswer | null }, null>
}

type PaperScope = { readonly paperId: string }
type PaperRequest<Request, Response> = Operation<PaperScope & { readonly request: Request }, Response>
type PaperConversationOperation<K extends keyof NativeAgentStandardOperations> = PaperRequest<
  NativeAgentStandardOperations[K]['args'], NativeAgentStandardOperations[K]['value']
>

/** Only explicitly defined Desktop operations are exposed by the bridge. */
export interface NativeAgentOperations extends NativeAgentStandardOperations {
  readonly 'paper.available': Operation<Record<string, never>, { readonly providers: readonly NativeAgentProvider[] }>
  readonly 'paper.observe': Operation<{ readonly paperId: string | null }, null>
  readonly 'paper.conversations.list': Operation<PaperScope, readonly NativeAgentConversation[]>
  readonly 'paper.conversations.create': Operation<PaperScope & ProviderProfileArgs & {
    readonly clientRequestId: string
  }, NativeAgentConversation>
  readonly 'paper.conversations.discard': PaperConversationOperation<'conversations.discard'>
  readonly 'paper.conversations.read': PaperConversationOperation<'conversations.read'>
  readonly 'paper.forget': PaperConversationOperation<'forget'>
  readonly 'paper.readEvents': PaperConversationOperation<'readEvents'>
  readonly 'paper.cancel': PaperConversationOperation<'cancel'>
  readonly 'paper.respondPermission': PaperConversationOperation<'respondPermission'>
  readonly 'paper.respondInput': PaperConversationOperation<'respondInput'>
  readonly 'paper.draftConfig.catalog': PaperRequest<(ConversationArgs | ProviderProfileArgs) & {
    readonly exact?: boolean
    readonly revalidate?: 'check' | 'refresh'
  }, NativeAgentStandardOperations['draftConfig.catalog']['value']>
  readonly 'paper.prepareConfig': PaperConversationOperation<'prepareConfig'>
  readonly 'paper.setConfig': PaperConversationOperation<'setConfig'>
  readonly 'paper.recheck': PaperRequest<ConversationArgs, null>
  readonly 'paper.action.confirm': PaperRequest<ConversationArgs & {
    readonly actionId: string; readonly choice?: NativeAgentSidebarReviewChoice
  }, NativeAgentSidebarConfirmation>
  readonly 'paper.action.dismiss': PaperRequest<ConversationArgs & { readonly actionId: string }, NativeAgentSidebarActionState>
  readonly 'paper.prompt': PaperRequest<ConversationArgs & { readonly clientRequestId: string; readonly text: string;
    readonly expectedDraft?: PaperNativeDraftIdentity
    readonly issueIds?: readonly string[]; readonly editRequested?: true; readonly reviewAfter?: true }, NativeAgentStandardOperations['prompt']['value']>
}

export type NativeAgentOperation = keyof NativeAgentOperations

export type NativeAgentReply<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: NativeAgentError }

/** Files the native image picker could not add, in selection order. */
export type NativeImageRejection = 'size' | 'pixels' | 'format'

export interface NativeAgentBridge {
  /**
   * Validate selected files without admitting a turn or retaining their contents.
   * @param files Images from the application document's file picker.
   * @returns One entry per selected file, with null for each accepted image.
   */
  checkImages?(files: readonly File[]): Promise<NativeAgentReply<readonly (NativeImageRejection | null)[]>>
  /**
   * Send a turn using native paths from File objects selected by the user.
   * @param args The owning conversation, idempotency key and prompt text.
   * @param files Images from the application document's file picker.
   * @returns The accepted turn or the selection error.
   */
  promptWithImages?(
    args: Omit<NativeAgentOperations['prompt']['args'], 'attachmentReceipts'>, files: readonly File[],
  ): Promise<NativeAgentReply<NativeAgentOperations['prompt']['value']>>
  /**
   * Invoke a Desktop Host operation with JSON values on the active application document.
   * @param op The operation to invoke.
   * @param args Parameters for that operation.
   * @returns The operation's result or a localized error descriptor.
   */
  request<K extends NativeAgentOperation>(op: K, args: NativeAgentOperations[K]['args']): Promise<NativeAgentReply<NativeAgentOperations[K]['value']>>
}
