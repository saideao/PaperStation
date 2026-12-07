/**
 * The paper assistant in the reading view's 助手 tab (layout-plan.html 2, 3 and 5). The assistant is an ordinary dsh
 * session in the paper's workspace running the internal `paperpanel-assistant` preset, so streaming, stop, retry
 * and history are dsh's own; this module only embeds that conversation in the 340px panel, draws the two cards the
 * assistant's tools propose, and keeps the pale indigo context strip above the composer (「意见 · …」「选中 · …」),
 * whose value goes to the service before the next message.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ISessions, SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { PropsLocale, PropsRenderFactories, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { cardOf, fixCard, pendingCards, setAssistantContext, type AssistantContext, type EditCard, type ReviewCard } from './assistant-bridge.ts'
import { cardStates, cardWaiting, EditCardView, ReviewCardView, setCardState } from './AssistantCards.tsx'
import type { PaperDraftCard } from './paper-draft-bridge.ts'
import { refreshDraft, usePaperDraft } from './paper-draft-store.ts'
import cardCss from './AssistantCards.module.css'
import { InlineRetryNotice, MarkdownCitationProvider, type MarkdownCitation } from '@deepseek-ai/dsh-client-ui-primitives'
import { LocalAgentError } from './LocalAgentError.tsx'
import { CitationChip } from './CitationChip.tsx'
import { readReview, reviewModels, type CitePlace, type PaperSummary, type ReviewModels } from './papers-bridge.ts'
import css from './assistant.module.css'

/** The internal preset the Host registers for the assistant (never listed to the author). */
export const ASSISTANT_PRESET = 'paperpanel-assistant'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    paperpanelAssistant: unknown
  }
}

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface SlotMap {
    /** The assistant's conversation inside the paper page's 助手 tab. */
    'paperpanel.assistant.conversation': { kind: 'single'; scope: 'session' }
  }
}

/** What the strip above the composer shows, and what goes to the service with the next message. */
export interface AssistantStrip {
  readonly label: string
  readonly context: AssistantContext
}

/** Assistant sessions this page opened, and the strip each one shows. */
export function createAssistantStrips() {
  return createSnapshotStore<ReadonlyMap<string, AssistantStrip | null>>(new Map())
}
export type AssistantStrips = ReturnType<typeof createAssistantStrips>

type SessionCard = { readonly id: string; readonly edit?: EditCard; readonly review?: ReviewCard; readonly compileFailure?: true }
/** The cards each assistant session proposed, in order; the dock above the composer draws the ones still waiting. */
const latestCards = createSnapshotStore<ReadonlyMap<string, readonly SessionCard[]>>(new Map())
/** session id → the waiting card the page asked to open (「修改」 on a comment that already has one). */
const openedCards = createSnapshotStore<ReadonlyMap<string, string>>(new Map())
/** card id → the grey line a page-made card shows on top. */
const cardNotices = createSnapshotStore<ReadonlyMap<string, string>>(new Map())

/**
 * The page's requests already carried out, by the request object the page keeps in its state: saving a version
 * re-creates the panel, and the new panel must not make the same card or send the same sentence again. (The page's
 * seq starts over when it leaves 阅读, so seq alone cannot tell a new request from an old one.)
 */
const takenRequests = new WeakSet<object>()
export function takeRequest(request: object): boolean {
  if (takenRequests.has(request)) return false
  takenRequests.add(request)
  return true
}

/** Show a card the page made (一键修改) in the session's dock, opened. */
function showEditCard(sessionId: string, card: EditCard): void {
  const list = latestCards.getSnapshot().get(sessionId) ?? []
  if (!list.some(entry => entry.id === card.cardId)) {
    latestCards.set(new Map(latestCards.getSnapshot()).set(sessionId, [...list, { id: card.cardId, edit: card }]))
  }
  openedCards.set(new Map(openedCards.getSnapshot()).set(sessionId, card.cardId))
}

/** The waiting edit card of this session that answers this comment, if there is one. */
function waitingCardFor(sessionId: string, issueId: string): string | undefined {
  const states = cardStates.getSnapshot()
  return (latestCards.getSnapshot().get(sessionId) ?? [])
    .findLast(card => card.edit?.issueId === issueId && cardWaiting(states.get(card.id)))?.id
}

/** What the plugin gives the paper page for the assistant. */
export interface AssistantHost {
  /** Open (or create) the paper's assistant session and retain it; release the reference when done. */
  open(paper: PaperSummary, workspaceId: string): Promise<SessionReference>
  /** Send a message to an assistant session as the author. */
  send(sessionId: string, text: string): Promise<void>
  /**
   * Send a message the page wrote for the author (「按这条意见改」, 「让助手按第 N 版重写」): if it does not go out, the
   * dock says 没发出去 with 再试一次 until a send succeeds.
   */
  say(sessionId: string, text: string): void
  readonly strips: AssistantStrips
  /** session id → the text that did not go out. */
  readonly failures: ObservableFailures
}

type ObservableFailures = ReturnType<typeof createSnapshotStore<ReadonlyMap<string, string>>>

/** The page's assistant host and its way to draw a retained session's conversation. */
export interface AssistantFrame {
  readonly host: AssistantHost
  readonly workspaceId: string
  readonly renderConversation: (reference: SessionReference) => ReactNode
}

const FrameContext = createContext<AssistantFrame | undefined>(undefined)

/** Provide the assistant frame to the reading view's 助手 tab. */
export const AssistantFrameProvider = FrameContext.Provider

const storageKey = (folder: string): string => `paperpanel.assistantSession:${folder}`

/**
 * The plugin's assistant host: one assistant session per paper, remembered in this browser profile.
 * @param sessions - the client's sessions service.
 * @returns the host.
 */
/** The session's model choice (the Host's `session.selectModel`), when the client has it. */
export type SelectModel = (request: {
  readonly sessionId: string
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
}) => Promise<unknown>

/**
 * The model a paper's new assistant starts on (Cindy 210be52f 2, Otto 9): the one its latest review ran on (a cross
 * review's first reviewer's when the review names no single model), else undefined (the app's default).
 * @returns the model, or undefined.
 */
export async function latestReviewModel(paper: Pick<PaperSummary, 'folder' | 'currentRevisionId'>):
Promise<{ readonly provider: string; readonly model: string } | undefined> {
  const review = await readReview(paper.folder, paper.currentRevisionId).catch(() => null)
  const named = review?.reviewerModel ?? review?.cross?.reviewers[0]
  return named === undefined ? undefined : { provider: named.provider, model: named.model }
}

export function createAssistantHost(sessions: ISessions, selectModel?: SelectModel): AssistantHost {
  const strips = createAssistantStrips()
  const failures = createSnapshotStore<ReadonlyMap<string, string>>(new Map())
  const settle = (sessionId: string, failed: string | undefined): void => {
    const next = new Map(failures.getSnapshot())
    if (failed === undefined) next.delete(sessionId); else next.set(sessionId, failed)
    failures.set(next)
  }
  const host: AssistantHost = {
    strips,
    failures,
    say(sessionId, text) {
      settle(sessionId, undefined)
      void host.send(sessionId, text).catch((error: unknown) => {
        console.warn('[paper] the message was not sent', error)
        settle(sessionId, text)
      })
    },
    async send(sessionId, text) {
      // A session scope's services are read with get(): reading the property directly throws without an inject.
      const conversation = sessions.scope(sessionId as SessionId)?.get('conversation')
      if (conversation === undefined) throw new Error('paperpanel: the assistant conversation is not open')
      await conversation.send(text)
    },
    async open(paper, workspaceId) {
      let remembered: string | null = null
      try { remembered = localStorage.getItem(storageKey(paper.folder)) } catch { /* storage unavailable */ }
      const known = remembered !== null && sessions.list.getSnapshot().byId[remembered as SessionId] !== undefined
      const id = known ? remembered as SessionId
        : await sessions.create({ workspaceId: workspaceId as never, cwd: paper.folder, agentPreset: ASSISTANT_PRESET })
      // A new assistant starts on the model of the paper's latest review; one already there keeps what was chosen in it
      // (the user's own choice comes first). A model no longer set up falls back to the default by itself.
      if (!known && selectModel !== undefined) {
        void latestReviewModel(paper).then(model => model === undefined ? undefined : selectModel({ sessionId: id, ...model }))
          .catch((error: unknown) => { console.warn('[paper] the assistant stays on the default model', error) })
      }
      try { localStorage.setItem(storageKey(paper.folder), id) } catch { /* storage unavailable */ }
      const next = new Map(strips.getSnapshot())
      if (!next.has(id)) { next.set(id, null); strips.set(next) }
      return sessions.retain(id, { source: 'paperpanelAssistant' })
    },
  }
  return host
}

/** Props of the assistant panel (the reading view renders it under 助手). */
export interface AssistantPanelProps extends PropsLocale<'paperpanelPaper'> {
  readonly paper: PaperSummary
  /** The comment selected on the board or in the reading view, with its title for the strip. */
  readonly selected?: { readonly id: string; readonly title: string } | undefined
  /** A passage selected on the pages. */
  readonly selection?: { readonly quote: string; readonly location: string } | undefined
  /**
   * The comment's actions, handled once per `seq` (the old app's 一键修改 / 按需修改 / 问助手):
   * - `ask`: the cursor goes into the composer;
   * - `fix` (一键修改): the comment's own fixes become an edit card at once, without the model; when it has none or
   *   they do not match the source, the assistant is asked to revise instead (as `revise`);
   * - `revise` (按需修改 with the author's `note`, or 修改 without one): sent as the author with the comment attached.
   * `fix` and `revise` open the comment's edit card that is still waiting instead of making another.
   */
  readonly request?: {
    readonly kind: 'ask' | 'fix' | 'revise'
    readonly issueId: string
    readonly seq: number
    readonly note?: string
  } | undefined
  /** A new version was saved from an edit card. */
  readonly onPaperChanged?: (() => void) | undefined
  /** 去阅读里看: show that version. */
  readonly onShowVersion?: ((revisionId: string) => void) | undefined
  /** The version whose pages the reading view shows (a new one still compiling is not it yet); the paper's current one when absent. */
  readonly revisionId?: string | undefined
  /** A quoted passage of an answer was clicked: outline it on the pages. */
  readonly onShowQuote?: ((place: CitePlace) => void) | undefined
  readonly onModel?: ((label: string | undefined) => void) | undefined
}

const PanelContext = createContext<Pick<AssistantPanelProps, 'paper' | 'onPaperChanged' | 'onShowVersion' | 'onModel'> & { models?: ReviewModels } | undefined>(undefined)

/**
 * Render the assistant's conversation for this paper.
 * @param props - the paper, what is selected, and the page's callbacks.
 * @returns the embedded conversation.
 */
export function AssistantPanel(props: AssistantPanelProps): ReactNode {
  const { paper, selected, selection, request, onPaperChanged, onShowVersion, onShowQuote, onModel, t } = props
  const citeRevision = props.revisionId ?? paper.currentRevisionId
  const frame = useContext(FrameContext)
  const [reference, setReference] = useState<SessionReference>()
  const [failed, setFailed] = useState<string>()
  const [models, setModels] = useState<ReviewModels>()
  useEffect(() => {
    if (frame === undefined) return
    let live = true
    let held: SessionReference | undefined
    void frame.host.open(paper, frame.workspaceId).then((value) => {
      if (!live) { value.release(); return }
      held = value
      setReference(value)
    }, (error: unknown) => {
      console.warn('[paper] the assistant could not open', paper.folder, error)
      if (live) setFailed(error instanceof Error ? error.message : String(error))
    })
    return () => { live = false; held?.release() }
  }, [frame, paper.folder])
  useEffect(() => {
    let live = true
    void reviewModels().then((value) => { if (live) setModels(value) }, () => undefined)
    return () => { live = false }
  }, [])
  // The strip follows what is selected: a passage on the pages wins over the selected comment.
  const sessionId = reference?.sessionId
  const strip = useMemo<AssistantStrip | null>(() => {
    if (selection !== undefined) return { label: t('assistant.strip.selection', { where: selection.location }), context: selection }
    if (selected !== undefined) return { label: t('assistant.strip.issue', { title: selected.title }), context: { issueId: selected.id } }
    return null
  }, [selected, selection, t])
  useEffect(() => {
    if (frame === undefined || sessionId === undefined) return
    const next = new Map(frame.host.strips.getSnapshot())
    next.set(sessionId, strip)
    frame.host.strips.set(next)
    void setAssistantContext(sessionId, strip?.context ?? null).catch((error: unknown) => {
      console.warn('[paper] the assistant context was not set', error)
    })
  }, [frame, sessionId, strip])
  // 「问助手」 on a selected passage: the cursor goes into the composer (a cleared selection leaves the cursor alone).
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selection === undefined || reference === undefined) return
    const editor = panelRef.current?.querySelector<HTMLElement>('[contenteditable="true"], textarea')
    editor?.focus()
  }, [selection, reference])
  // 「问助手」 / 「修改」: once per seq, after the session is open.
  useEffect(() => {
    if (request === undefined || frame === undefined || sessionId === undefined || !takeRequest(request)) return
    if (request.kind === 'ask') {
      panelRef.current?.querySelector<HTMLElement>('[contenteditable="true"], textarea')?.focus()
      return
    }
    const waiting = waitingCardFor(sessionId, request.issueId)
    if (waiting !== undefined) {
      openedCards.set(new Map(openedCards.getSnapshot()).set(sessionId, waiting))
      return
    }
    const note = request.note?.trim()
    const prompt = note === undefined || note === '' ? t('assistant.revisePrompt') : t('assistant.reviseWithNote', { note })
    const revise = (): void => {
      void setAssistantContext(sessionId, { issueId: request.issueId })
        .catch((error: unknown) => { console.warn('[paper] the comment was not attached', error) })
        .then(() => { frame.host.say(sessionId, prompt) })
    }
    if (request.kind === 'revise') { revise(); return }
    void fixCard(sessionId, paper.folder, request.issueId).then((made) => {
      if (!('card' in made)) { revise(); return }
      if (made.skipped.length > 0) {
        cardNotices.set(new Map(cardNotices.getSnapshot()).set(made.card.cardId,
          t('assistant.card.fixPartial', { total: made.card.edits.length + made.skipped.length, skipped: made.skipped.length })))
      }
      showEditCard(sessionId, made.card)
      if (made.skipped.length === 0) return
      // The fixes whose original text did not match the source go to the assistant to be rewritten.
      const lines = made.skipped.map(fix => t('assistant.fixSkippedLine', { before: fix.before, after: fix.after })).join('\n')
      void setAssistantContext(sessionId, { issueId: request.issueId })
        .catch((error: unknown) => { console.warn('[paper] the comment was not attached', error) })
        .then(() => { frame.host.say(sessionId, t('assistant.fixSkipped', { lines })) })
    }, (error: unknown) => {
      console.warn('[paper] one-click fix failed, asking the assistant', error)
      revise()
    })
  }, [request, frame, sessionId, paper.folder, t])
  const value = useMemo(() => ({ paper, onPaperChanged, onShowVersion, onModel, ...(models === undefined ? {} : { models }) }),
    [paper, onPaperChanged, onShowVersion, onModel, models])
  // A passage the answer quotes (⟦…⟧) becomes a place label when it is found in exactly one place on the shown pages.
  const renderCite = useCallback(({ quote, alone }: MarkdownCitation): ReactNode => (
    <CitationChip quote={quote} alone={alone} target={{ folder: paper.folder, revisionId: citeRevision, onShow: onShowQuote }} t={t} />
  ), [paper.folder, citeRevision, onShowQuote, t])
  if (frame === undefined) return null
  if (failed !== undefined) return <div className={css.empty}>{t('assistant.failed')}</div>
  if (reference === undefined) return <div className={css.empty}>{t('assistant.opening')}</div>
  return (
    <PanelContext.Provider value={value}>
      <MarkdownCitationProvider render={renderCite}>
        <div ref={panelRef} className={css.panel} data-pp-assistant="">{frame.renderConversation(reference)}</div>
      </MarkdownCitationProvider>
    </PanelContext.Provider>
  )
}

/** Fixed chat view for the embedded conversation (no trajectory or view switch). */
function FixedChat(props: ConversationViewsProps): ReactNode {
  return <>{props.renderSlot('conversation.session', { view: 'chat' })}</>
}

/** The embedded conversation, as dsh's own sidebar chat embeds one. */
export function AssistantConversation({
  sessionId, useSession, useConversation, useSessions, useProjection, renderFactorySlot, t,
}: PropsRuntime<'paperpanel.assistant.conversation'> & PropsRenderFactories & PropsLocale<'paperpanelPaper'>): ReactNode {
  const session = useSession(value => value)
  const conversation = useConversation(value => value)
  const panel = useContext(PanelContext)
  const selection = useProjection('modelSelection', value => value?.next ?? value?.lastUsed)
  const chosen = selection ?? panel?.models?.default
  const label = chosen === undefined ? undefined
    : panel?.models?.options.find(option => option.model === chosen.model && option.provider === chosen.provider)?.label ?? chosen.model
  const onModel = panel?.onModel
  useEffect(() => { onModel?.(label) }, [label, onModel])
  const active = conversation.activeTargets.size > 0 || (!session.blank && !session.awaitingFirstTurn) || session.running
  const shellPhase = active ? 'active' : session.promptAttempted ? 'engaging' : 'blank'
  const summaryBlank = useSessions(state => state.byId[sessionId]?.blank)
  // The panel never shows dsh's new-conversation hero (its greeting and workspace picker): the composer stays docked
  // under an empty conversation, with the context strip above it (layout-plan.html 2). Under the composer only the
  // model and the context ring: the paper is fixed and the assistant only proposes cards.
  const settling = shellPhase === 'blank' && session.openState === 'loading' && summaryBlank !== true
  const content = renderFactorySlot('conversation.content', {
    variant: 'embedded', phase: settling ? 'settling' : 'active', hero: false,
    composer: { placeholder: t('assistant.placeholder'), modelOnly: true },
  }, { slots: { views: FixedChat } })
  return (
    <>
      {shellPhase === 'blank' && !settling && (
        <div className={css.hint} data-pp-assistant-hint="">
          <p>{t('assistant.hint.ask')}</p>
          <p>{t('assistant.hint.cards')}</p>
        </div>
      )}
      {content}
    </>
  )
}

/**
 * A card the assistant proposed, from the tool result's presentation data. A finished turn folds its tool rows away,
 * so the card is not drawn in the row: it is handed to the dock above the composer, which shows the session's latest.
 * @param props - the tool call.
 * @returns nothing in the conversation flow.
 */
export function AssistantToolView(props: ToolCallViewProps & PropsLocale<'paperpanelPaper'>): ReactNode {
  const block = props.phase === 'preparing' ? undefined : props.block
  const settled = block !== undefined && 'kind' in block && !block.isError ? block : undefined
  const meta = settled?.meta
  const { callId } = props
  const sessionId = (props as { sessionId?: string }).sessionId
  useEffect(() => {
    if (sessionId === undefined || meta === undefined) return
    const { edit, review, compileFailure: failed } = cardOf(meta)
    const compileFailure = props.toolName === 'propose_edits' && failed === true
    if (edit === undefined && review === undefined && !compileFailure) return
    const id = edit?.cardId ?? review?.cardId ?? callId
    const list = latestCards.getSnapshot().get(sessionId) ?? []
    if (list.some(card => card.id === id)) return
    const next = new Map(latestCards.getSnapshot())
    next.set(sessionId, [...list, {
      id, ...(edit === undefined ? {} : { edit }), ...(review === undefined ? {} : { review }),
      ...(compileFailure ? { compileFailure } : {}),
    }])
    latestCards.set(next)
    if (compileFailure) return
    // A card the service no longer holds (answered before, or from an earlier run of the app) cannot be answered.
    if (!cardStates.getSnapshot().has(id)) {
      void pendingCards(sessionId).then((held) => {
        if (!held.includes(id) && !cardStates.getSnapshot().has(id)) setCardState(id, { phase: 'gone' })
      }, () => undefined)
    }
  }, [sessionId, meta, callId, props.toolName])
  return null
}

/** A draft card's phase in the dock's terms: waiting ('open') until accepted, saved or declined. */
function draftPhase(card: PaperDraftCard): string {
  return card.state === 'pending' || (card.state === 'conflict' && !card.changes.some(change => change.state === 'active')) ? 'open' : card.state
}

/**
 * The cards above the composer (Max): the latest card's one-line result once answered (gone when the next card
 * comes), then the cards still waiting, only one open at a time (the newest unless the author opens another), the
 * rest one line each. The area takes at most 45% of the panel and scrolls inside itself.
 */
function LatestCard({ sessionId, agent, prefill, t }: {
  readonly sessionId: string
  readonly agent?: string | undefined
  readonly prefill?: ((text: string) => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const panel = useContext(PanelContext)
  const frame = useContext(FrameContext)
  const all = useSyncExternalStore(listener => latestCards.subscribe(listener), () => latestCards.getSnapshot())
  const states = useSyncExternalStore(listener => cardStates.subscribe(listener), () => cardStates.getSnapshot())
  const openedMap = useSyncExternalStore(listener => openedCards.subscribe(listener), () => openedCards.getSnapshot())
  const notices = useSyncExternalStore(listener => cardNotices.subscribe(listener), () => cardNotices.getSnapshot())
  // Edit cards stand where the paper's draft says (#41): read it again when a card arrives or a version is saved, and
  // keep each card's phase in the shared card states, so the dock and 「按这条意见改」 see accepted cards as answered.
  const folder = panel?.paper.folder
  const draft = usePaperDraft(folder)
  const versionCount = panel?.paper.revisions.length ?? 0
  const listSize = (all.get(sessionId) ?? []).length
  useEffect(() => {
    if (folder !== undefined && listSize > 0) void refreshDraft(folder)
  }, [folder, versionCount, listSize])
  useEffect(() => {
    if (draft === undefined) return
    for (const card of all.get(sessionId) ?? []) {
      const held = card.edit === undefined ? undefined : draft.cards.find(entry => entry.cardId === card.id)
      if (held === undefined) continue
      const phase = draftPhase(held)
      const local = (cardStates.getSnapshot().get(card.id) as { phase?: string } | undefined)?.phase
      if (local === phase || (local === 'dismissed' && phase !== 'open')) continue
      setCardState(card.id, { phase })
    }
  }, [draft, all, sessionId])
  const opened = openedMap.get(sessionId)
  const setOpened = (cardId: string): void => { openedCards.set(new Map(openedCards.getSnapshot()).set(sessionId, cardId)) }
  const list = all.get(sessionId) ?? []
  const waiting = list.filter(card => !card.compileFailure && cardWaiting(states.get(card.id)))
  const last = list.at(-1)
  const compileFailure = last?.compileFailure === true
  const lastPhase = (states.get(last?.id ?? '') as { phase?: string } | undefined)?.phase
  const answered = last !== undefined && !cardWaiting(states.get(last.id)) && lastPhase !== 'gone' && lastPhase !== 'dismissed' ? last : undefined
  const open = waiting.find(card => card.id === opened) ?? waiting.at(-1)
  if (!compileFailure && answered === undefined && waiting.length === 0) return null
  const model = panel?.models?.default
  const label = panel?.models?.options.find(option => option.model === model?.model)?.label
  const chosen = model === undefined ? undefined : { provider: model.provider, id: model.model, ...(label === undefined ? {} : { label }) }
  const rewrite = (card: EditCard): void => {
    setCardState(card.cardId, { phase: 'dismissed' })
    frame?.host.say(sessionId, t('assistant.card.rewriteCurrentAsk', { note: card.note }))
  }
  const draw = (card: SessionCard, dismissible: boolean) => {
    const onDismiss = dismissible ? () => { setCardState(card.id, { phase: 'dismissed' }) } : undefined
    const edit = card.edit
    return edit !== undefined
      ? <EditCardView key={card.id} card={edit} folder={folder} notice={notices.get(card.id)} source={panel?.paper.kind === 'docx' ? 'docx' : 'latex'}
        t={t} onDismiss={onDismiss} onShowVersion={panel?.onShowVersion} onRewrite={rewrite} />
      : card.review !== undefined
        ? <ReviewCardView key={card.id} card={card.review} folder={folder} t={t} model={chosen} onDismiss={onDismiss} />
        : null
  }
  const summary = (card: SessionCard) => (
    <button key={card.id} type="button" className={cardCss.summary} onClick={() => { setOpened(card.id) }}>
      <span>{card.edit !== undefined
        ? t('assistant.card.pendingEdit', { where: card.edit.location, n: card.edit.edits.length })
        : t('assistant.card.pendingReview', { scope: card.review?.scopeLabel ?? '' })}</span>
    </button>
  )
  return (
    <div className={css.cards} data-pp-assistant-cards="">
      {compileFailure && (
        <InlineRetryNotice message={t('assistant.compileFailed', { agent: agent ?? t('side.assistant') })}
          retryLabel={t('assistant.compileRetry')}
          onRetry={prefill === undefined ? undefined : () => { prefill(t('assistant.compileRetryPrompt')) }} />
      )}
      {answered !== undefined && draw(answered, true)}
      {waiting.map(card => card === open ? draw(card, false) : summary(card))}
    </div>
  )
}

/**
 * The pale indigo strip above the composer: what the next message is about; × clears it.
 * @param props - the session and the page's strips.
 * @returns the strip, or nothing for other sessions.
 */
export function AssistantStripView(
  { sessionId, host, agent, prefill, t }: {
    readonly sessionId: string | undefined
    readonly host: AssistantHost
    readonly agent?: string | undefined
    readonly prefill?: ((text: string) => void) | undefined
  } & PropsLocale<'paperpanelPaper'>,
): ReactNode {
  const strips = host.strips
  const all = useSyncExternalStore(listener => strips.subscribe(listener), () => strips.getSnapshot())
  const failed = useSyncExternalStore(listener => host.failures.subscribe(listener), () => host.failures.getSnapshot())
  const strip = sessionId === undefined ? undefined : all.get(sessionId)
  const unsent = sessionId === undefined ? undefined : failed.get(sessionId)
  if (sessionId === undefined || (strip === undefined && unsent === undefined)) return null
  const clear = (): void => {
    const next = new Map(strips.getSnapshot())
    next.set(sessionId, null)
    strips.set(next)
    void setAssistantContext(sessionId, null).catch((error: unknown) => { console.warn('[paper] clearing the context failed', error) })
  }
  return (
    <>
      <LatestCard sessionId={sessionId} agent={agent} prefill={prefill} t={t} />
      {strip !== null && strip !== undefined && (
        <div className={css.strip} data-pp-assistant-strip="">
          <span className={css.stripText}>{strip.label}</span>
          <button type="button" className={css.stripClear} aria-label="×" onClick={clear}>×</button>
        </div>
      )}
      {unsent !== undefined && (
        <div className={css.unsent} data-pp-assistant-unsent="">
          <span>{t('assistant.sendFailed')}</span>
          <button type="button" className={css.unsentRetry} onClick={() => { host.say(sessionId, unsent) }}>{t('assistant.sendRetry')}</button>
        </div>
      )}
    </>
  )
}

/**
 * Register the assistant's slot entries: the embedded conversation, the two cards, and the strip.
 * @param ctx - client root context.
 * @param host - the assistant host.
 * @param ns - the page's locale namespace.
 */
export function registerAssistant(ctx: ClientContext, host: AssistantHost, ns: string): void {
  ctx.slots.inject('conversation.chat.localVersionError', () => ctx.slots.register({
    name: 'conversation.chat.localVersionError', locale: ns as never,
  }, ({ provider, switchModel, t }: PropsRuntime<'conversation.chat.localVersionError'> & PropsLocale<'paperpanelPaper'>) => (
    <LocalAgentError code="version_check_failed" provider={provider} onSwitch={switchModel} onContinue={undefined} t={t} />
  )))
  ctx.slots.inject('paperpanel.assistant.conversation', () => ctx.slots.register(
    { name: 'paperpanel.assistant.conversation', locale: ns as never }, AssistantConversation as never))
  for (const key of ['propose_edits', 'propose_review']) {
    ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({ name: 'tool.call.toolview', key, locale: ns as never }, AssistantToolView as never))
  }
  const Dock = ({ sessionId, useProjection, t }: PropsRuntime<'conversation.input.dock'> & PropsLocale<'paperpanelPaper'>): ReactNode => {
    const panel = useContext(PanelContext)
    const selection = useProjection('modelSelection', value => value?.lastUsed ?? value?.next)
    const agent = panel?.models?.options.find(option => option.model === selection?.model && option.provider === selection.provider)?.label
      ?? selection?.model
    const prefill = (value: string): void => {
      const scope = ctx.sessions.scope(sessionId)
      const input = scope === undefined ? undefined : scope.get('conversation')?.input.for(scope)
      input?.setDraft(value)
      input?.focus()
    }
    return <AssistantStripView sessionId={sessionId} host={host} agent={agent} prefill={prefill} t={t} />
  }
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    { name: 'conversation.input.dock', id: 'paperpanel-assistant-strip', locale: ns as never }, Dock as never))
}
