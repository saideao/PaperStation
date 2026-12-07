/**
 * The native Agent panel's state and its calls to the Desktop Host (`window.paperpanelNativeAgents`): which agent and
 * folder a new chat uses, the open conversation and its folded events, sending, stopping and answering approvals.
 * Events are re-read from the Host by seq (250 ms while a turn runs or waits), so leaving the panel and coming back,
 * or a reloaded window, loses nothing — the view is rebuilt from the Host's record.
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import {
  nativeAgentsBridge, type NativeAgentBridge, type NativeAgentConversation, type NativeAgentConversationId,
  type NativeAgentError, type NativeAgentInteractionId, type NativeAgentLegacyCursor, type NativeAgentLegacyHistory,
  type NativeAgentProject, type NativeAgentProvider,
  type NativeAgentProviderStatus, type NativeAgentReply, type NativeAgentHistoryEntry, type NativeAgentRegion,
  type NativeAgentConfigOption, type NativeAgentConversationRef, type NativeAgentConversationSearchHit,
  type NativeAgentWorkspaceConversation,
} from './contract.ts'
import { EMPTY_VIEW, foldEvents, runningTurn, type ConversationView } from './projection.ts'

/**
 * The Code Agent Project of what the Agent page has open: the open conversation's (as the Host files it), else the new
 * chat's chosen Project (not the default folder taken for want of one).
 * @param state - the panel's state.
 * @returns the Project's Workspace id, or undefined.
 */
export function projectOfOpen(state: NativeState): string | undefined {
  const open = state.conversation?.conversationId
  if (open !== undefined) {
    const matches = (item: NativeAgentWorkspaceConversation): boolean =>
      item.kind === 'native' && item.conversation.conversationId === open
    const row = state.workspaceRows.find(matches) ?? state.archivedRows.find(matches)
    return row?.workspaceId ?? undefined
  }
  return state.project?.workspaceId
}

/** How often, and how far apart, a start-up listing or classification the Host could not answer is asked again. */
export const ROWS_RETRIES = 5
export const RETRY_MS = 1000

/** The providers in their picker order (Max v1.1 section 1). */
export const PROVIDERS: readonly NativeAgentProvider[] = ['claude-code', 'codex', 'codebuddy']

/** Everything the panel draws. */
export interface NativeState {
  /** Per provider, the last probe (absent: not probed yet). */
  providers: Partial<Record<NativeAgentProvider, NativeAgentProviderStatus>>
  /** The agent a new chat will use. */
  draftProvider: NativeAgentProvider
  /** The folder a new chat will use. */
  project: NativeAgentProject | null
  /** PaperStation (Cindy c0ab79b4 #3): the chosen Project's folder could not be opened; the chip is back to 「选择 Project」. */
  projectNotice?: 'unavailable' | undefined
  /** The open conversation, if any (undefined: the new-chat page). */
  conversation?: NativeAgentConversation
  view: ConversationView
  /** A send/stop/answer that failed before the Host took it. */
  failure?: NativeAgentError | undefined
  /** A message is on its way to the Host. */
  sending: boolean
  /** The user pressed stop and the turn has not ended yet. */
  stopRequested: boolean
  /** The agent menu is open (it opens on arrival from the model menu's switch). */
  pickerOpen: boolean
  versionRetrying?: NativeAgentProvider | undefined
  /** A blank native draft opened from the dsh model composer. */
  draftPrefill?: { readonly text: string; readonly seq: number } | undefined
  /** PaperStation's own Agent conversations, newest first (the sidebar's 「对话」 rows). */
  conversations: readonly NativeAgentConversation[]
  /**
   * PaperStation (#UI-design:#33, Otto 3a9e66b1): the Code Agent tree's rows, each filed under a Project's Workspace id
   * (null: 「未归入 Project」); PaperStation's own conversations and old `cli:` main chats.
   */
  workspaceRows: readonly NativeAgentWorkspaceConversation[]
  archivedRows: readonly NativeAgentWorkspaceConversation[]
  /** Changes only when the Host acknowledges an archive operation, invalidating open search results. */
  archiveChange: number
  archiveNotice: ArchiveNotice | null
  /** The chosen agent's sessions in the chosen folder (Max v1.1 section 6), as far as loaded. */
  history?: HistoryState | undefined
  /** Terminal-history links learned during background refresh, by provider and project. */
  terminalHistory: ReadonlyMap<string, boolean>
  /** The open conversation was still open in a terminal when it was opened here (Max v1.1 6b). */
  busyNotice: boolean
  /** A sign-in in progress (Max v1.1 section 7), per agent. */
  logins: Partial<Record<NativeAgentProvider, { loginId: string; kind: 'browser' | 'terminal' | 'apiKey' }>>
  /** The agent whose card shows the API key form instead of its sign-in buttons. */
  keyForm?: NativeAgentProvider | undefined
  /** The new-chat page's model and mode menus before the first message (Otto e94afa5fdb, Max a95b020e). */
  prepared?: PreparedState | undefined
}

/** Feedback survives removal of the row that reported it. */
export type ArchiveNotice = { readonly seq: number } & (
  | { readonly kind: 'archived'; readonly row: NativeAgentWorkspaceConversation }
  | { readonly kind: 'archiveFailed' | 'unarchiveFailed' }
)

function rowRef(row: NativeAgentWorkspaceConversation): NativeAgentConversationRef {
  return row.kind === 'native'
    ? { kind: 'native', conversationId: row.conversation.conversationId }
    : { kind: row.kind, sessionId: row.sessionId }
}

export function workspaceRowKey(row: NativeAgentWorkspaceConversation): string {
  return row.kind === 'native' ? row.conversation.conversationId : `${row.kind}:${row.sessionId}`
}

function rowUpdated(row: NativeAgentWorkspaceConversation): number {
  return row.kind === 'native' ? row.conversation.updatedAt : row.updatedAt
}

/**
 * The new chat's settings, read when its model or mode menu first opens: a local conversation for the chosen agent and
 * folder, and the options the agent offers before any message. The first message goes into that same conversation.
 */
export interface PreparedState {
  /** The agent and folder it was read for (`provider|projectId`); another choice makes it stale. */
  key: string
  status: 'loading' | 'ready' | 'failed'
  conversation?: NativeAgentConversation | undefined
  config?: readonly NativeAgentConfigOption[] | undefined
  /** A choice is on its way to the agent; sending waits for it. */
  applying: boolean
  provisional?: true
}

/**
 * The key the new chat's settings belong to.
 * @param state - the panel state.
 * @returns The provider and the registered or default project.
 */
export function preparedKey(state: Pick<NativeState, 'draftProvider' | 'project'>): string {
  return `${state.draftProvider}|${state.project?.id ?? 'default'}`
}

/**
 * The new chat's settings when they belong to the chosen agent and folder.
 * @param state - the panel state.
 * @returns them, or undefined.
 */
export function currentPrepared(state: NativeState): PreparedState | undefined {
  const key = preparedKey(state)
  return state.prepared?.key === key ? state.prepared : undefined
}

/** An answer to an agent's question, by field id. */
export type InputAnswer = Readonly<Record<string, string | number | boolean | readonly string[]>>

/** One agent's sessions in one folder. */
export interface HistoryState {
  key: string
  entries: readonly NativeAgentHistoryEntry[]
  nextCursor: string | null
  /** The agent can list its sessions at all (CodeBuddy may not). */
  available: boolean
  loading: boolean
}

const PROJECT_KEY = 'paperstation.nativeAgents.project'
const PROVIDER_KEY = 'paperstation.nativeAgents.provider'
const POLL_MS = 250
/** Events per read; the Host allows at most 128. */
const PAGE = 128
/** How often a waiting sign-in is re-checked. */
const LOGIN_POLL_MS = 1500

/** The panel's controller. */
export interface NativeController {
  readonly store: SnapshotStore<NativeState>
  /** Whether the Desktop app offers native Agents at all. */
  available(): boolean
  /** Re-probe the three agents. */
  probe(refresh?: boolean, provider?: NativeAgentProvider): void
  retryVersion(providerId: NativeAgentProvider): void
  refreshModels(manual?: boolean): Promise<boolean>
  /** Start the agent's own sign-in (terminal or browser); the card waits while the probe says checking. */
  beginLogin(providerId: NativeAgentProvider, methodId: string, kind: 'browser' | 'terminal' | 'apiKey'): Promise<boolean>
  /** Give up a sign-in in progress. */
  cancelLogin(providerId: NativeAgentProvider): void
  /** Show or hide the API key form on an agent's card. */
  showKeyForm(providerId: NativeAgentProvider | undefined): void
  /** Save an API key for the agent the way PaperStation stores its other keys, then check it. */
  setApiKey(providerId: NativeAgentProvider, key: string, region?: NativeAgentRegion): Promise<boolean>
  /** Probe the three agents and tell whether one can be used now (ready, or sign-in checked when connecting). */
  anyUsable(): Promise<boolean>
  /** Show the new-chat page (with the agent menu open when asked), keeping the agent of the closed conversation. */
  openDraft(openPicker?: boolean, prefill?: string): void
  setPickerOpen(open: boolean): void
  chooseProvider(providerId: NativeAgentProvider): void
  pickProject(): Promise<void>
  chooseProject(project: NativeAgentProject): void
  /**
   * PaperStation (#UI-design:#33): use a Code Agent Project's folder for the new chat (`projects.open`).
   * @param workspaceId - the Project's Workspace id; the Host reads its folder.
   */
  useProject(workspaceId: string): Promise<void>
  /** Workspace most recently chosen for the blank draft, including one still opening. */
  draftWorkspaceId(): string | undefined
  /** PaperStation (Max 91e78ea0 #4): the Code Agent page's own 新会话 starts with no Project chosen (「选择 Project」). */
  clearProject(): void
  send(text: string, files?: readonly File[]): Promise<boolean>
  stop(): void
  respondPermission(requestId: NativeAgentInteractionId, optionId: string, confirmed?: boolean): void
  /** Change one of the agent's own settings (Max v1.1 section 5), by its key; confirmed after the first-time warning. */
  setConfig(key: string, value: string | boolean, confirmed?: boolean): void
  /**
   * Read settings for the selected Agent and Project, or the default directory.
   */
  prepareSettings(): Promise<void>
  /** Show previously loaded metadata for the current draft without creating a session. */
  warmDraftSettings(): void
  /** Change one of the new chat's settings; sending waits until the agent has it. */
  setDraftConfig(key: string, value: string | boolean, confirmed?: boolean): Promise<void>
  /** The Agent page was left (back to 「模型」, another sidebar chat): drop the unsent new chat (Otto 23de3749). */
  leaveDraft(): void
  /** Answer the agent's question (null: decline it). */
  respondInput(requestId: NativeAgentInteractionId, answer: InputAnswer | null): void
  /** Re-read PaperStation's own Agent conversations. */
  refreshConversations(): void
  searchWorkspaceRows: (query: string) => Promise<NativeAgentReply<readonly NativeAgentConversationSearchHit[]>>
  setWorkspaceRowArchived: (row: NativeAgentWorkspaceConversation, archived: boolean) => Promise<void>
  dismissArchiveNotice: (seq: number) => void
  /**
   * PaperStation (#UI-design:#33): the Host's paper / default / project kind for each dsh Workspace.
   * @param workspaceIds - every Workspace's id (the Host reads their folders).
   * @returns kind by Workspace id, or undefined when the Host could not answer.
   */
  classifyWorkspaces(workspaceIds: readonly string[]): Promise<ReadonlyMap<string, 'paper' | 'default' | 'project'> | undefined>
  /** Refresh the terminal-history links for the draft's Project in the background. */
  refreshHistoryPreview(): void
  /** Load the chosen agent's sessions in the chosen folder (more: the next page). */
  loadHistory(more?: boolean): void
  /** Load one agent's sessions in the open conversation's folder (the agent menu's 「历史会话…」). */
  historyFor(providerId: NativeAgentProvider): void
  /** Continue one of those sessions here. */
  openHistory(entry: NativeAgentHistoryEntry): Promise<boolean>
  /** Show one of PaperStation's own Agent conversations. */
  openConversation(conversation: NativeAgentConversation): void
  /**
   * Resume an old `cli:` main chat's own native session here (Otto design section 8); on success it is the open
   * conversation. The reply's error is for the read-only bar to explain.
   */
  readLegacy(
    sessionId: string, older?: NativeAgentLegacyCursor, binding?: NativeAgentConversationId,
  ): Promise<NativeAgentReply<NativeAgentLegacyHistory>>
  continueLegacy(sessionId: string): Promise<NativeAgentReply<NativeAgentConversation>>
  dismissBusyNotice(): void
  /** Stop polling (plugin disposal). */
  dispose(): void
}

let idSeq = 0
/** A request id unique in this window. */
export function requestId(): string {
  idSeq += 1
  return `${Date.now().toString(36)}-${idSeq}-${Math.random().toString(36).slice(2, 8)}`
}

/** A Host call that never throws: a missing bridge or a rejected promise becomes an error reply. */
async function call<T>(run: (bridge: NativeAgentBridge) => Promise<NativeAgentReply<T>>): Promise<NativeAgentReply<T>> {
  const bridge = nativeAgentsBridge()
  if (bridge === undefined) return { ok: false, error: { code: 'DISABLED', messageKey: 'disabled', retryable: false } }
  try {
    return await run(bridge)
  } catch {
    return { ok: false, error: { code: 'IO_FAILURE', messageKey: 'io', retryable: true } }
  }
}

/** Read a remembered value (the caller checks its shape). */
function remembered(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? undefined : JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
}

/** A remembered folder, if it still has the right shape. */
function rememberedProject(): NativeAgentProject | null {
  const value = remembered(PROJECT_KEY) as Partial<NativeAgentProject> | undefined
  return typeof value?.id === 'string' && typeof value.cwd === 'string' ? value as NativeAgentProject : null
}

/** Remember a value (best effort). */
function remember(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private mode or a full store: the choice just isn't remembered.
  }
}

/**
 * Make the controller.
 * @returns it.
 */
export function createNativeController(): NativeController {
  const savedProvider = PROVIDERS.find(providerId => providerId === remembered(PROVIDER_KEY))
  const store = createSnapshotStore<NativeState>({
    providers: {},
    draftProvider: savedProvider ?? 'claude-code',
    project: rememberedProject(),
    view: EMPTY_VIEW,
    sending: false,
    stopRequested: false,
    pickerOpen: false,
    conversations: [],
    workspaceRows: [],
    archivedRows: [],
    archiveChange: 0,
    archiveNotice: null,
    terminalHistory: new Map(),
    busyNotice: false,
    logins: {},
  })
  const patch = (next: Partial<NativeState>): void => { store.set({ ...store.getSnapshot(), ...next }) }
  let timer: ReturnType<typeof setTimeout> | undefined
  let reading = false
  let disposed = false
  let historySeq = 0
  let historyPreviewSeq = 0
  const loginTimers = new Map<NativeAgentProvider, ReturnType<typeof setTimeout>>()
  /** The latest folder choice; an older `projects.open` answering late is dropped (Cindy c0ab79b4 #3). */
  let projectSeq = 0
  let openingWorkspaceId: string | undefined
  let draftPrefillSeq = 0
  /** The latest Code Agent row listing; an older one answering late is dropped (Otto c40a92b9). */
  let rowsSeq = 0
  let archiveNoticeSeq = 0
  let archiveNoticeTimer: ReturnType<typeof setTimeout> | undefined
  const archiveWork = new Set<string>()
  const alive = (): boolean => !disposed
  /**
   * A complete row listing the Host could not answer (often at start-up, before it is ready) is asked again shortly,
   * a few times (Cindy bb07e98c), so the Code Agent tree does not stay empty until something else refreshes it.
   */
  let rowsRetries = 0
  let rowsRetry: ReturnType<typeof setTimeout> | undefined
  /** The new chat's local conversation per `provider|project` (at most the chosen one; the rest are discarded). */
  const preparedConversations = new Map<string, NativeAgentConversation>()
  /** Identity of the latest settings read; anything that drops the new chats moves it on. */
  let prepareSeq = 0
  let preparing: string | undefined
  let versionRetryEpoch = 0

  /** A new local conversation; a signed-out agent with a key saved here runs on that key (Otto 7e8f2df3). */
  const keyProfile = (providerId: NativeAgentProvider): boolean => {
    const status = store.getSnapshot().providers[providerId]
    return status?.state !== 'ready' && status?.apiKeyConfigured === true
  }
  const createConversation = (projectId: NativeAgentProject['id'] | undefined, providerId: NativeAgentProvider) => {
    const viaKey = keyProfile(providerId)
    return call(bridge => bridge.request('conversations.create', {
      ...projectId === undefined ? {} : { projectId }, providerId, clientRequestId: requestId(), ...viaKey ? { authMode: 'apiKey' as const } : {},
    }))
  }

  /** The settings a conversation's events end on (after a change in the new chat's menus). */
  const readConfig = async (conversationId: NativeAgentConversationId): Promise<readonly NativeAgentConfigOption[] | undefined> => {
    let view = EMPTY_VIEW
    for (;;) {
      const reply = await call(bridge => bridge.request('readEvents', { conversationId, afterSeq: view.seq, limit: PAGE }))
      if (!reply.ok) return undefined
      view = foldEvents(view, reply.value.events)
      if (reply.value.nextCursor === null || reply.value.events.length === 0) return view.config
    }
  }

  /**
   * Drop the new chats nobody will send to: every one but `keep` (Otto 16cbc843 — the Host clears an unsent local
   * draft, cancels a read in progress, and the agent keeps no session of it; Cindy b9b64f8d).
   */
  const discardPrepared = (keep?: string): void => {
    // A read still waiting for its conversation is now stale; when the conversation arrives it is dropped (Otto cfaec2ec).
    prepareSeq += 1
    preparing = undefined
    for (const [key, conversation] of preparedConversations) {
      if (key === keep) continue
      preparedConversations.delete(key)
      void call(bridge => bridge.request('conversations.discard', { conversationId: conversation.conversationId }))
    }
    const prepared = store.getSnapshot().prepared
    if (prepared !== undefined && prepared.key !== keep) patch({ prepared: undefined })
  }

  /** After a choice of agent or folder: drop the new chats only when the pair really changed (Otto 132949ec). */
  const moved = (before: string): void => {
    const after = preparedKey(store.getSnapshot())
    if (after !== before) discardPrepared(after)
  }

  const updateProvider = (providerId: NativeAgentProvider, status: NativeAgentProviderStatus): void => {
    const current = store.getSnapshot()
    const previous = current.providers[providerId]
    if (providerId === current.draftProvider && current.conversation === undefined && previous !== undefined
      && (previous.version !== status.version || previous.state !== status.state
        || previous.apiKeyConfigured !== status.apiKeyConfigured)) {
      discardPrepared()
    }
    patch({ providers: { ...current.providers, [providerId]: status } })
  }

  /** Replace the new chat's settings, unless the user has since chosen another agent or folder. */
  const settle = (key: string, next: PreparedState): void => {
    if (store.getSnapshot().prepared?.key === key) patch({ prepared: next })
  }

  /** While a sign-in waits, re-probe until the agent is ready (done) or no longer checking (cancelled elsewhere). */
  const watchLogin = (providerId: NativeAgentProvider): void => {
    const tick = (): void => {
      loginTimers.delete(providerId)
      if (disposed || store.getSnapshot().logins[providerId] === undefined) return
      void call(bridge => bridge.request('providers.probe', { providerId })).then((reply) => {
        if (!reply.ok) { loginTimers.set(providerId, setTimeout(tick, LOGIN_POLL_MS)); return }
        updateProvider(providerId, reply.value)
        if (reply.value.state === 'checking') { loginTimers.set(providerId, setTimeout(tick, LOGIN_POLL_MS)); return }
        const { [providerId]: _done, ...rest } = store.getSnapshot().logins
        patch({ logins: rest })
      })
    }
    loginTimers.set(providerId, setTimeout(tick, LOGIN_POLL_MS))
  }

  const schedule = (): void => {
    if (disposed || timer !== undefined) return
    timer = setTimeout(() => {
      timer = undefined
      void readMore()
    }, POLL_MS)
  }

  const sameEventSource = (current: NativeAgentConversation | undefined, previous: NativeAgentConversation): boolean =>
    current?.conversationId === previous.conversationId && current.legacySessionId === previous.legacySessionId
    && current.legacyReplayThrough === previous.legacyReplayThrough

  /** Fold everything after the current seq, a page (the Host's maximum, 128) at a time; keep reading while a turn runs or waits. */
  const readMore = async (): Promise<void> => {
    const conversation = store.getSnapshot().conversation
    if (conversation === undefined || reading) return
    reading = true
    try {
      for (;;) {
        const reply = await call(bridge => bridge.request('readEvents', {
          conversationId: conversation.conversationId, afterSeq: store.getSnapshot().view.seq, limit: PAGE,
        }))
        const state = store.getSnapshot()
        if (!sameEventSource(state.conversation, conversation)) return
        if (!reply.ok) {
          if (reply.error.retryable) schedule()
          else patch({ failure: reply.error })
          return
        }
        // A reset means the window moved past our cursor: rebuild from what the Host returns.
        const base = reply.value.reset === true ? EMPTY_VIEW : state.view
        const view = foldEvents(base, reply.value.events)
        const live = runningTurn(view) !== undefined || state.sending
        const wasLive = runningTurn(base) !== undefined
        patch({ view, stopRequested: live && state.stopRequested })
        if (conversation.providerId === 'codebuddy' && conversation.authMode === 'native'
          && reply.value.events.some(row => row.event.type === 'turn.ended')) controller.probe(false, 'codebuddy')
        if (wasLive && !live) controller.refreshConversations()
        if (reply.value.nextCursor !== null && reply.value.events.length > 0) continue
        if (live) schedule()
        return
      }
    } finally {
      reading = false
      // A new conversation or replay boundary needs a fresh event read.
      const now = store.getSnapshot().conversation
      if (!disposed && now !== undefined && !sameEventSource(now, conversation)) void readMore()
    }
  }

  const controller: NativeController = {
    store,
    available: () => nativeAgentsBridge() !== undefined,
    probe: (refresh = false, provider) => {
      void call(bridge => bridge.request('draftConfig.warm', {}))
      for (const providerId of provider === undefined ? PROVIDERS : [provider]) {
        const epoch = versionRetryEpoch
        void call(bridge => bridge.request('providers.probe', { providerId, ...refresh ? { refresh } : {} })).then((reply) => {
          if (!reply.ok || disposed || (providerId === 'codex'
            && (epoch !== versionRetryEpoch || store.getSnapshot().versionRetrying === providerId))) return
          updateProvider(providerId, reply.value)
        })
      }
    },
    retryVersion: (providerId) => {
      const state = store.getSnapshot()
      if (disposed || state.versionRetrying !== undefined || providerId !== 'codex') return
      versionRetryEpoch += 1
      patch({ versionRetrying: providerId })
      void call(bridge => bridge.request('providers.probe', { providerId, retryVersion: true })).then((reply) => {
        if (disposed) return
        if (reply.ok) updateProvider(providerId, reply.value)
        patch({ versionRetrying: undefined })
      })
    },
    beginLogin: async (providerId, methodId, kind) => {
      const reply = await call(bridge => bridge.request('providers.beginLogin', { providerId, methodId }))
      if (!reply.ok) { patch({ failure: reply.error }); return false }
      patch({ logins: { ...store.getSnapshot().logins, [providerId]: { loginId: reply.value.loginId, kind } } })
      watchLogin(providerId)
      return true
    },
    cancelLogin: (providerId) => {
      const login = store.getSnapshot().logins[providerId]
      if (login === undefined) return
      const { [providerId]: _gone, ...rest } = store.getSnapshot().logins
      patch({ logins: rest })
      void call(bridge => bridge.request('providers.cancelLogin', { providerId, loginId: login.loginId })).then(() => { controller.probe() })
    },
    showKeyForm: (providerId) => { patch({ keyForm: providerId }) },
    setApiKey: async (providerId, key, region) => {
      const reply = await call(bridge => bridge.request('providers.setApiKey', {
        providerId, key, ...region === undefined ? {} : { region },
      }))
      if (!reply.ok || !reply.value.configured) { patch({ failure: reply.ok ? undefined : reply.error }); return false }
      const state = store.getSnapshot()
      if (state.draftProvider === providerId && state.conversation === undefined) discardPrepared()
      patch({ keyForm: undefined })
      controller.probe()
      return true
    },
    anyUsable: async () => {
      void call(bridge => bridge.request('draftConfig.warm', {}))
      const replies = await Promise.all(PROVIDERS.map(providerId => call(bridge => bridge.request('providers.probe', { providerId }))))
      const providers = { ...store.getSnapshot().providers }
      for (const reply of replies) if (reply.ok) providers[reply.value.providerId] = reply.value
      patch({ providers })
      return replies.some(reply => reply.ok && (reply.value.state === 'ready' || reply.value.state === 'authUnknown'))
    },
    openDraft: (openPicker = false, prefill) => {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      const { conversation: closed, failure: _failure, ...rest } = store.getSnapshot()
      store.set({
        ...rest, draftProvider: closed?.providerId ?? rest.draftProvider, view: EMPTY_VIEW, sending: false,
        stopRequested: false, pickerOpen: openPicker, busyNotice: false,
        draftPrefill: prefill === undefined ? undefined : { text: prefill, seq: ++draftPrefillSeq },
      })
      if (openPicker) controller.probe(true)
    },
    setPickerOpen: (open) => {
      if (open && !store.getSnapshot().pickerOpen) controller.probe(true)
      patch({ pickerOpen: open })
    },
    chooseProvider: (providerId) => {
      remember(PROVIDER_KEY, providerId)
      const before = preparedKey(store.getSnapshot())
      patch({ draftProvider: providerId, pickerOpen: false })
      moved(before)
    },
    draftWorkspaceId: () => openingWorkspaceId ?? store.getSnapshot().project?.workspaceId,
    clearProject: () => {
      projectSeq += 1
      openingWorkspaceId = undefined
      const state = store.getSnapshot()
      patch({ project: null, projectNotice: undefined })
      moved(preparedKey(state))
      if (state.project !== null) controller.refreshHistoryPreview()
    },
    useProject: async (workspaceId) => {
      projectSeq += 1
      const mine = projectSeq
      openingWorkspaceId = workspaceId
      const reply = await call(bridge => bridge.request('projects.open', { workspaceId }))
      if (mine !== projectSeq || disposed) return
      openingWorkspaceId = undefined
      const state = store.getSnapshot()
      if (reply.ok) {
        remember(PROJECT_KEY, reply.value)
        patch({ project: reply.value, projectNotice: undefined })
      } else {
        // The folder is gone or unreadable: no stale folder carries on; the chip asks again and says why.
        patch({ project: null, projectNotice: 'unavailable' })
      }
      moved(preparedKey(state))
      if (state.project?.id !== store.getSnapshot().project?.id) controller.refreshHistoryPreview()
    },
    pickProject: async () => {
      const reply = await call(bridge => bridge.request('projects.pick', {}))
      if (reply.ok && reply.value !== null) controller.chooseProject(reply.value)
    },
    chooseProject: (project) => {
      projectSeq += 1
      openingWorkspaceId = undefined
      remember(PROJECT_KEY, project)
      const state = store.getSnapshot()
      patch({ project, projectNotice: undefined })
      moved(preparedKey(state))
      if (state.project?.id !== project.id) controller.refreshHistoryPreview()
    },
    send: async (text, files = []) => {
      const trimmed = text.trim()
      const state = store.getSnapshot()
      if (trimmed === '' || state.sending || runningTurn(state.view) !== undefined) return false
      patch({ sending: true, failure: undefined })
      let conversation = state.conversation
      const draftKey = conversation === undefined ? preparedKey(state) : undefined
      if (conversation === undefined) {
        // The new chat's menus are still applying a choice: the message waits for it (Max a95b020e).
        if (currentPrepared(state)?.applying === true) { patch({ sending: false }); return false }
        // A draft with a confirmed choice stays bound to its original conversation.
        const key = preparedKey(state)
        conversation = preparedConversations.get(key)
        if (conversation === undefined) {
          const created = await createConversation(state.project?.id, state.draftProvider)
          if (!created.ok) { patch({ sending: false, failure: created.error }); return false }
          conversation = created.value
        }
        preparedConversations.set(key, conversation)
      }
      const conversationId: NativeAgentConversationId = conversation.conversationId
      const args = { conversationId, clientRequestId: requestId(), text: trimmed }
      const sent = await call((bridge) => {
        if (files.length === 0) return bridge.request('prompt', args)
        return bridge.promptWithImages?.(args, files) ?? Promise.resolve({
          ok: false, error: { code: 'ATTACHMENT_UNSUPPORTED', messageKey: 'nativeAgent.error.ATTACHMENT_UNSUPPORTED', retryable: false },
        })
      })
      if (!sent.ok) { patch({ sending: false, failure: sent.error }); return false }
      if (draftKey !== undefined && store.getSnapshot().conversation === undefined && preparedKey(store.getSnapshot()) === draftKey) {
        preparedConversations.delete(draftKey)
        discardPrepared()
        patch({ conversation, view: EMPTY_VIEW, prepared: undefined })
      }
      patch({ sending: false })
      void readMore()
      controller.refreshConversations()
      return true
    },
    stop: () => {
      const state = store.getSnapshot()
      const turn = runningTurn(state.view)
      if (state.conversation === undefined || turn === undefined || state.stopRequested) return
      patch({ stopRequested: true })
      const conversationId = state.conversation.conversationId
      void call(bridge => bridge.request('cancel', { conversationId, turnId: turn.turnId as never })).then((reply) => {
        if (!reply.ok) patch({ stopRequested: false, failure: reply.error })
        void readMore()
      })
    },
    respondPermission: (interactionId, optionId, confirmed = false) => {
      const conversation = store.getSnapshot().conversation
      if (conversation === undefined) return
      void call(bridge => bridge.request('respondPermission', {
        conversationId: conversation.conversationId, requestId: interactionId, optionId, ...confirmed ? { confirmed: true } : {},
      })).then((reply) => {
        if (!reply.ok) patch({ failure: reply.error })
        void readMore()
      })
    },
    setConfig: (key, value, confirmed = false) => {
      const conversation = store.getSnapshot().conversation
      if (conversation === undefined) return
      void call(bridge => bridge.request('setConfig', {
        conversationId: conversation.conversationId, key, value, ...confirmed ? { confirmed: true } : {},
      })).then((reply) => {
        if (!reply.ok) patch({ failure: reply.error })
        void readMore()
      })
    },
    warmDraftSettings: () => {
      const state = store.getSnapshot()
      const key = preparedKey(state)
      if (disposed || state.conversation !== undefined || state.prepared?.applying === true
        || (state.prepared !== undefined && state.prepared.provisional !== true)) return
      const token = prepareSeq
      const providerId = state.draftProvider
      const identity = state.providers[providerId]
      const viaKey = keyProfile(providerId)
      const args = {
        ...state.project === null ? {} : { projectId: state.project.id },
        providerId,
        ...viaKey ? { authMode: 'apiKey' as const } : {},
      }
      const live = (): boolean => {
        const current = store.getSnapshot()
        return !disposed && current.conversation === undefined && prepareSeq === token && preparing === undefined
          && currentPrepared(current)?.applying !== true && preparedKey(current) === key && current.providers[providerId] === identity
      }
      void (async () => {
        const cached = await call(bridge => bridge.request('draftConfig.catalog', args))
        if (!live() || !cached.ok) return
        if (cached.value === null && currentPrepared(store.getSnapshot())?.provisional === true) patch({ prepared: undefined })
        if (cached.value !== null) {
          patch({ prepared: {
            key, status: 'ready', config: cached.value.options, applying: false,
            ...cached.value.exact ? {} : { provisional: true },
          } })
          if (cached.value.exact) return
        }
        if (identity?.state !== 'ready' && identity?.state !== 'authUnknown' && !viaKey) return
        const fresh = await call(bridge => bridge.request('draftConfig.catalog', { ...args, exact: true }))
        const prepared = currentPrepared(store.getSnapshot())
        if (live() && fresh.ok && fresh.value !== null
          && (prepared === undefined || (prepared.provisional === true && !prepared.applying))) {
          patch({ prepared: { key, status: 'ready', config: fresh.value.options, applying: false } })
        }
      })()
    },
    refreshModels: async (manual = false) => {
      const state = store.getSnapshot()
      const conversation = state.conversation
      const prepared = currentPrepared(state)
      const providerId = conversation?.providerId ?? state.draftProvider
      const projectId = conversation?.project.id ?? state.project?.id
      const viaKey = conversation !== undefined ? conversation.authMode === 'apiKey' : keyProfile(providerId)
      const token = prepareSeq
      const target = prepared?.conversation
      const reply = await call(bridge => bridge.request('draftConfig.catalog', {
        ...target !== undefined && conversation === undefined ? { conversationId: target.conversationId } : {
          providerId, ...projectId === undefined ? {} : { projectId }, ...viaKey ? { authMode: 'apiKey' as const } : {},
        },
        revalidate: manual ? 'refresh' : 'check',
      }))
      if (!reply.ok || reply.value === null || disposed || token !== prepareSeq) return false
      const current = store.getSnapshot()
      if (current.conversation?.conversationId !== conversation?.conversationId) return false
      if (conversation === undefined) {
        if (preparing !== undefined || currentPrepared(current)?.applying === true) return true
        patch({ prepared: { key: preparedKey(current), status: 'ready', applying: false, config: reply.value.options,
          conversation: currentPrepared(current)?.conversation } })
      } else {
        const advertised = reply.value.options
        const config = current.view.config?.map((option) => {
          const fresh = advertised.find(candidate => candidate.key === option.key && candidate.category === 'model')
          if (fresh?.options === undefined || option.category !== 'model') return option
          const selected = option.options?.find(choice => choice.id === (option.pendingValue ?? option.currentValue))
          const options = selected === undefined || fresh.options.some(choice => choice.id === selected.id)
            ? fresh.options : [...fresh.options, selected]
          return { ...option, options }
        })
        if (config !== undefined) patch({ view: { ...current.view, config } })
      }
      return true
    },
    prepareSettings: async () => {
      if (store.getSnapshot().conversation !== undefined) return
      if (disposed) return
      const state = store.getSnapshot()
      const key = preparedKey(state)
      const known = currentPrepared(state)
      if (preparing === key || known?.status === 'ready' && known.provisional !== true) return
      const providerId = state.draftProvider
      const projectId = state.project?.id
      discardPrepared(key)
      const token = prepareSeq
      const live = (): boolean => token === prepareSeq && !disposed
      preparing = key
      try {
        let conversation = preparedConversations.get(key)
        if (conversation === undefined) {
          const created = await createConversation(projectId, providerId)
          if (!created.ok) {
            if (live()) patch({ prepared: { key, status: 'failed', applying: false } })
            return
          }
          conversation = created.value
          // If the user moved on while the draft was being created, leave no local row.
          if (!live()) {
            void call(bridge => bridge.request('conversations.discard', { conversationId: created.value.conversationId }))
            return
          }
          preparedConversations.set(key, conversation)
        }
        const conversationId = conversation.conversationId
        const cached = await call(bridge => bridge.request('draftConfig.catalog', { conversationId }))
        if (!live()) return
        const preview = cached.ok ? cached.value : null
        if (preview !== null) {
          patch({ prepared: { key, status: 'ready', conversation, config: preview.options, applying: false,
            ...preview.exact ? {} : { provisional: true } } })
          if (!preview.exact) {
            const updated = await call(bridge => bridge.request('draftConfig.catalog', { conversationId, exact: true }))
            const current = currentPrepared(store.getSnapshot())
            if (live() && updated.ok && updated.value !== null && current?.applying !== true
              && current?.provisional === true) {
              settle(key, { key, status: 'ready', conversation, config: updated.value.options, applying: false })
            }
          }
          return
        }
        patch({ prepared: { key, status: 'loading', conversation, applying: false } })
        const reply = await call(bridge => bridge.request('prepareConfig', { conversationId }))
        if (!live()) return
        settle(key, reply.ok
          ? { key, status: 'ready', conversation, config: reply.value, applying: false }
          : { key, status: 'failed', conversation, applying: false })
      } finally {
        if (live()) preparing = undefined
      }
    },
    setDraftConfig: async (key, value, confirmed = false) => {
      const prepared = currentPrepared(store.getSnapshot())
      if (prepared?.status !== 'ready' || prepared.applying) return
      patch({ prepared: { ...prepared, applying: true } })
      const token = prepareSeq
      let conversation = prepared.conversation
      if (conversation === undefined) {
        const state = store.getSnapshot()
        const created = await createConversation(state.project?.id, state.draftProvider)
        if (!created.ok) {
          if (token === prepareSeq) {
            settle(prepared.key, { ...prepared, applying: false })
            patch({ failure: created.error })
          }
          return
        }
        conversation = created.value
        if (token !== prepareSeq || disposed) {
          void call(bridge => bridge.request('conversations.discard', { conversationId: created.value.conversationId }))
          return
        }
        preparedConversations.set(prepared.key, conversation)
      }
      const conversationId = conversation.conversationId
      const reply = await call(bridge => bridge.request('setConfig', {
        conversationId, key, value, ...confirmed ? { confirmed: true } : {},
      }))
      const config = reply.ok ? await readConfig(conversationId) : undefined
      if (token !== prepareSeq || disposed) return
      if (config === undefined) settle(prepared.key, { ...prepared, conversation, applying: false })
      else {
        const { provisional: _provisional, ...exact } = prepared
        settle(prepared.key, { ...exact, conversation, applying: false, config })
      }
      if (!reply.ok) patch({ failure: reply.error })
    },
    leaveDraft: () => {
      historyPreviewSeq += 1
      discardPrepared()
    },
    respondInput: (interactionId, answer) => {
      const conversation = store.getSnapshot().conversation
      if (conversation === undefined) return
      void call(bridge => bridge.request('respondInput', {
        conversationId: conversation.conversationId, requestId: interactionId, answer,
      })).then((reply) => {
        if (!reply.ok) patch({ failure: reply.error })
        void readMore()
      })
    },
    classifyWorkspaces: async (workspaceIds) => {
      const reply = await call(bridge => bridge.request('workspaces.classify', { workspaceIds }))
      return reply.ok ? new Map(reply.value.map(row => [row.workspaceId, row.kind])) : undefined
    },
    searchWorkspaceRows: query => call(bridge => bridge.request('conversations.search', { query })),
    setWorkspaceRowArchived: async (row, archived) => {
      const key = workspaceRowKey(row)
      if (!alive() || archiveWork.has(key)) return
      archiveWork.add(key)
      try {
        const reply = await call(bridge => bridge.request('conversations.setArchived', { ...rowRef(row), archived }))
        if (!alive()) return
        const seq = ++archiveNoticeSeq
        if (archiveNoticeTimer !== undefined) clearTimeout(archiveNoticeTimer)
        const archiveNotice: ArchiveNotice | null = !reply.ok
          ? { seq, kind: archived ? 'archiveFailed' : 'unarchiveFailed' }
          : archived ? { seq, kind: 'archived', row } : null
        archiveNoticeTimer = archiveNotice === null ? undefined : setTimeout(() => { controller.dismissArchiveNotice(seq) }, 4000)
        if (!reply.ok) { patch({ archiveNotice }); return }
        const latest = store.getSnapshot()
        const remove = (rowItem: NativeAgentWorkspaceConversation): boolean => workspaceRowKey(rowItem) !== key
        const active = latest.workspaceRows.filter(remove)
        const archivedRows = latest.archivedRows.filter(remove)
        const destination = archived ? archivedRows : active
        destination.push(row)
        destination.sort((a, b) => rowUpdated(b) - rowUpdated(a))
        patch({ workspaceRows: active, archivedRows, archiveChange: latest.archiveChange + 1, archiveNotice })
        controller.refreshConversations()
      } finally { archiveWork.delete(key) }
    },
    dismissArchiveNotice: (seq) => {
      if (store.getSnapshot().archiveNotice?.seq !== seq) return
      if (archiveNoticeTimer !== undefined) clearTimeout(archiveNoticeTimer)
      archiveNoticeTimer = undefined
      patch({ archiveNotice: null })
    },
    refreshConversations: () => {
      void call(bridge => bridge.request('conversations.list', {})).then((reply) => {
        // A new chat whose settings were read but has no message yet never shows as a row (Cindy b9b64f8d).
        const prepared = new Set([...preparedConversations.values()].map(conversation => conversation.conversationId))
        if (reply.ok) patch({ conversations: reply.value.filter(conversation => !prepared.has(conversation.conversationId)) })
      })
      // The rows at once, then again once the Host has recognised the old `cli:` chats (Otto c40a92b9); a listing a
      // newer refresh has overtaken is dropped, and the quick one never replaces the complete one.
      rowsSeq += 1
      const mine = rowsSeq
      const current = (): boolean => mine === rowsSeq && !disposed
      let complete = false
      if (rowsRetry !== undefined) { clearTimeout(rowsRetry); rowsRetry = undefined }
      const apply = (reply: NativeAgentReply<readonly NativeAgentWorkspaceConversation[]>, withLegacy: boolean): void => {
        if (!current()) return
        if (!reply.ok) {
          if (withLegacy && rowsRetries < ROWS_RETRIES) {
            rowsRetries += 1
            rowsRetry = setTimeout(() => { rowsRetry = undefined; controller.refreshConversations() }, RETRY_MS)
          }
          return
        }
        if (complete && !withLegacy) return
        if (withLegacy) { complete = true; rowsRetries = 0 }
        const prepared = new Set([...preparedConversations.values()].map(conversation => conversation.conversationId))
        patch({ workspaceRows: reply.value.filter(row => row.kind !== 'native' || !prepared.has(row.conversation.conversationId)) })
      }
      void call(bridge => bridge.request('conversations.listByWorkspace', {})).then((reply) => { apply(reply, false) })
      void call(bridge => bridge.request('conversations.listByWorkspace', { waitForLegacy: true })).then(async (reply) => {
        apply(reply, true)
        if (!reply.ok || !current()) return
        const archived = await call(bridge => bridge.request('conversations.listByWorkspace', { archive: 'archived' }))
        if (current() && archived.ok) patch({ archivedRows: archived.value })
      })
    },
    refreshHistoryPreview: () => {
      const { draftProvider, project } = store.getSnapshot()
      const mine = ++historyPreviewSeq
      const current = (): boolean => !disposed && mine === historyPreviewSeq
      const providers = [draftProvider, ...PROVIDERS.filter(provider => provider !== draftProvider)]
      void (async () => {
        for (const providerId of providers) {
          if (!current()) return
          const reply = await call(bridge => bridge.request('history.preview', {
            providerId, ...(project === null ? {} : { projectId: project.id }),
          }))
          if (!current()) return
          if (!reply.ok) continue
          const key = preparedKey({ draftProvider: providerId, project })
          const next = new Map(store.getSnapshot().terminalHistory)
          next.delete(key)
          next.set(key, reply.value.hasTerminal)
          const oldest = next.keys().next().value
          if (next.size > 48 && oldest !== undefined) next.delete(oldest)
          patch({ terminalHistory: next })
        }
      })()
    },
    loadHistory: (more = false) => {
      const state = store.getSnapshot()
      const providerId = state.draftProvider
      const projectId = state.project?.id
      const key = `${providerId}|${projectId ?? ''}`
      const previous = state.history?.key === key ? state.history : undefined
      if (more && (previous === undefined || previous.nextCursor === null || previous.loading)) return
      const cursor = more ? previous?.nextCursor ?? undefined : undefined
      historySeq += 1
      const seq = historySeq
      const kept = more ? previous?.entries ?? [] : []
      patch({ history: { key, entries: kept, nextCursor: null, available: previous?.available ?? true, loading: true } })
      void call(bridge => bridge.request('history.list', {
        providerId, ...projectId === undefined ? {} : { projectId }, ...cursor === undefined ? {} : { cursor },
      })).then((reply) => {
        // Only the latest request lands: an older one for the same list would duplicate rows.
        const current = store.getSnapshot().history
        if (seq !== historySeq || current?.key !== key) return
        if (!reply.ok) { patch({ history: { ...current, loading: false, available: false } }); return }
        patch({ history: {
          key, entries: [...kept, ...reply.value.entries], nextCursor: reply.value.nextCursor,
          available: reply.value.available, loading: false,
        } })
      })
    },
    historyFor: (providerId) => {
      const state = store.getSnapshot()
      patch({ draftProvider: providerId, ...state.conversation === undefined ? {} : { project: state.conversation.project } })
      controller.loadHistory()
    },
    openHistory: async (entry) => {
      const state = store.getSnapshot()
      if (state.sending) return false
      patch({ sending: true, failure: undefined })
      const projectId = state.project?.id
      const opened = await call(bridge => bridge.request('openHistory', {
        providerId: state.draftProvider, historyId: entry.id, clientRequestId: requestId(),
        ...projectId === undefined ? {} : { projectId },
      }))
      if (!opened.ok) { patch({ sending: false, failure: opened.error }); return false }
      discardPrepared()
      patch({ sending: false, conversation: opened.value, view: EMPTY_VIEW, busyNotice: entry.externalBusy === true, pickerOpen: false })
      void readMore()
      controller.refreshConversations()
      return true
    },
    openConversation: (conversation) => {
      if (sameEventSource(store.getSnapshot().conversation, conversation)) return
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      discardPrepared()
      patch({
        conversation, view: EMPTY_VIEW, sending: false, stopRequested: false, busyNotice: false, failure: undefined, pickerOpen: false,
      })
      void readMore()
    },
    readLegacy: (sessionId, older, binding) => call(bridge => bridge.request('legacy.read', {
      sessionId, ...(older === undefined ? {} : { older }), ...(binding === undefined ? {} : { binding }),
    })),
    continueLegacy: async (sessionId) => {
      const reply = await call(bridge => bridge.request('continueLegacy', { sessionId, clientRequestId: requestId() }))
      if (!reply.ok || disposed) return reply
      patch({ draftProvider: reply.value.providerId, project: reply.value.project })
      controller.openConversation(reply.value)
      controller.refreshConversations()
      return reply
    },
    dismissBusyNotice: () => { patch({ busyNotice: false }) },
    dispose: () => {
      if (archiveNoticeTimer !== undefined) clearTimeout(archiveNoticeTimer)
      discardPrepared()
      disposed = true
      for (const timer of loginTimers.values()) clearTimeout(timer)
      if (timer !== undefined) clearTimeout(timer)
      if (rowsRetry !== undefined) clearTimeout(rowsRetry)
    },
  }
  return controller
}
