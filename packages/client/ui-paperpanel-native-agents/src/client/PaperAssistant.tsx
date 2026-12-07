/** The paper-only assistant, using the same transcript, composer and interaction cards as Code Agent. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ComposerControlRow, IconChevronDownOutlineRegular, IconInfoOutlineRegular, IconWarningTriangleOutlineRegular,
  InlineRetryNotice, ScrollToBottomButton, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  NativeAgentConfigOption, NativeAgentConversation, NativeAgentConversationId, NativeAgentProvider, NativeAgentProviderStatus,
  NativeAgentSidebarAction, NativeAgentSidebarReviewChoice, NativeAgentTurnId, PaperNativeSidebarSlot,
} from './contract.ts'
import { nativeAgentsBridge } from './contract.ts'
import { AgentDropdown } from './AgentDropdown.tsx'
import { statusLine } from './AgentMenu.tsx'
import { ApprovalCard } from './ApprovalCard.tsx'
import { useModeCycle } from './useModeCycle.ts'
import { ComposerSlot } from './ComposerSlot.tsx'
import { useTranscriptTail } from './useTranscriptTail.ts'
import { Composer } from './Composer.tsx'
import { DangerDialog, ModelPicker, ModePicker, choiceText, inPlanMode, type DraftMenus } from './ConfigBar.tsx'
import { requestId, RETRY_MS, ROWS_RETRIES } from './controller.ts'
import { relativeTime } from './format.ts'
import { diffBlockLabels, markdownLabels } from './labels.ts'
import { PlanCard } from './PlanCard.tsx'
import { EMPTY_VIEW, foldEvents, type TurnView } from './projection.ts'
import { PROVIDER_NAMES, ProviderIcon } from './ProviderIcon.tsx'
import { QuestionCard } from './QuestionCard.tsx'
import { Transcript } from './Transcript.tsx'
import css from './PaperAssistant.module.css'

type Owner = PaperNativeSidebarSlot<ReactNode>['owner']

interface SendContext {
  readonly issueIds: readonly string[]
  readonly editRequested?: true
  readonly reviewAfter?: true
}
type Props = Owner & {
  readonly children?: ReactNode
  readonly t: TranslateNS<'paperpanelNativeAgents'>
  readonly conversationT: () => TranslateNS<'conversation'>
  readonly useScheme: <U>(select: (scheme: 'light' | 'dark') => U) => U
}
type Provider = NativeAgentProvider | 'api'
type Choice = { readonly key: string; readonly value: string; readonly confirmed?: boolean }

const providers = Object.keys(PROVIDER_NAMES) as NativeAgentProvider[]
const conversationPreference = (paper: string, provider: NativeAgentProvider): string => `paper-agent-session:${paper}:${provider}`

function preference(paperId: string): Provider {
  const saved = localStorage.getItem('paper-agent-provider:' + paperId)
  return providers.find(provider => provider === saved) ?? 'api'
}

export function PaperAssistant(props: Props): ReactNode {
  return <PaperAssistantForPaper key={props.paperId} {...props} />
}

function PaperAssistantForPaper({
  children, t, paperId, visible, request, blocked, apiModel, draftReturn, composerInput, prepareDraft, changed, onProvider, checkOriginal,
  onActivity, renderCard, renderReview, useScheme, conversationT,
}: Props): ReactNode {
  const bridge = nativeAgentsBridge()
  const ct = conversationT()
  const dark = useScheme(scheme => scheme === 'dark')
  const [capable, setCapable] = useState<readonly NativeAgentProvider[]>()
  // The 「稿件读不出来」 bar: its 「看原因」 explains the whole bar, so the pinned bubble is placed against the bar (with the
  // theme gap) rather than over its words (Max 4ca630c9 #1, 4015fff6).
  const sourceBar = useRef<HTMLDivElement>(null)
  const refreshAvailability = useRef<() => void>()
  const lastVisible = useRef(visible)
  const [selected, setSelected] = useState<Provider>(() => preference(paperId))
  const provider = selected === 'api' || !capable?.includes(selected) ? undefined : selected
  const name = provider === undefined ? t('paper.api') : PROVIDER_NAMES[provider]
  const [conversation, setConversation] = useState<NativeAgentConversation>()
  const [history, setHistory] = useState<readonly NativeAgentConversation[]>([])
  const [menu, setMenu] = useState<'providers' | 'history'>()
  const [statuses, setStatuses] = useState<Partial<Record<NativeAgentProvider, NativeAgentProviderStatus>>>({})
  const [view, setView] = useState(EMPTY_VIEW)
  const [settings, setSettings] = useState<readonly NativeAgentConfigOption[]>()
  const [menuStatus, setMenuStatus] = useState<DraftMenus['status']>('idle')
  const [choices, setChoices] = useState<readonly Choice[]>([])
  const [danger, setDanger] = useState<{ label: string; apply: () => void }>()
  const [prefill, setPrefill] = useState<SendContext & { text: string; seq: number }>()
  const [failure, setFailure] = useState<string>()
  const [copyCheck, setCopyCheck] = useState<{ turnId: string; state: 'checking' | 'occupied' | 'released' }>()
  const [sending, setSending] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [sent, setSent] = useState<SendContext & { turnId: NativeAgentTurnId; text: string }>()
  const sendInProgress = useRef(false)
  const selectionGeneration = useRef(0)
  const consumed = useRef<number>()
  const currentView = useRef(EMPTY_VIEW)
  const refreshEvents = useRef<(conversationId: NativeAgentConversationId) => void>()
  const last = view.turns.at(-1)
  const lastResult = last?.sidebarResult
  const copyState = copyCheck?.turnId === last?.turnId ? copyCheck?.state : undefined
  const copyHeld = lastResult?.status === 'refused' && lastResult.reason === 'reap_unverified' && copyState !== 'released'
  const active = last?.ended === undefined ? last?.state : undefined
  const conversationId = conversation?.conversationId
  const catalog = view.config ?? settings
  const displayedConfig = catalog?.map((option) => {
    const choice = choices.find(candidate => candidate.key === option.key)
    return choice === undefined ? option : { ...option, pendingValue: choice.value }
  })
  const permission = view.pending.find(item => item.type === 'permission.requested')
  const question = view.pending.find(item => item.type === 'input.requested')
  const scroll = useRef<HTMLDivElement>(null)
  // The narrow paper page shows this panel as a drawer: it opens itself when the agent waits for the author and marks
  // its switch while the agent runs (Max #底座:#52 1d1d3f0a 二).
  const activity = (permission !== undefined || question !== undefined) && !stopping ? 'waiting'
    : active !== undefined || sending ? 'running' : 'idle'
  useEffect(() => { onActivity?.(activity) }, [activity, onActivity])
  useEffect(() => () => { onActivity?.('idle') }, [onActivity])

  useEffect(() => {
    if (bridge === undefined) return
    let generation = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = async (mine: number, remaining: number): Promise<void> => {
      const reply = await bridge.request('paper.available', {}).catch(() => undefined)
      if (generation !== mine) return
      if (reply === undefined || (!reply.ok && reply.error.code === 'IO_FAILURE')) {
        if (remaining > 0) timer = setTimeout(() => { void check(mine, remaining - 1) }, RETRY_MS)
        return
      }
      setCapable(reply.ok ? reply.value.providers : [])
    }
    const refresh = (): void => {
      clearTimeout(timer)
      void check(++generation, ROWS_RETRIES)
    }
    refreshAvailability.current = refresh
    refresh()
    return () => {
      generation++
      clearTimeout(timer)
      refreshAvailability.current = undefined
    }
  }, [bridge])

  useEffect(() => {
    if (bridge === undefined || capable === undefined || !visible || menu !== 'providers') return
    let mounted = true
    for (const candidate of capable) {
      void bridge.request('providers.probe', { providerId: candidate, refresh: true }).then((result) => {
        if (mounted && result.ok) setStatuses(previous => ({ ...previous, [candidate]: result.value }))
      }, () => undefined)
    }
    return () => { mounted = false }
  }, [bridge, capable, menu, visible])

  useEffect(() => {
    onProvider(provider, provider === undefined ? undefined : <ProviderIcon providerId={provider} size={16} dark={dark} />)
  }, [provider, onProvider, dark])

  useEffect(() => {
    if (bridge === undefined || provider === undefined || conversationId !== undefined) return
    const saved = localStorage.getItem(conversationPreference(paperId, provider)) as NativeAgentConversationId | null
    if (saved === null) return
    let mounted = true
    void bridge.request('paper.conversations.read', { paperId, request: { conversationId: saved } }).then((reply) => {
      if (mounted && reply.ok && reply.value.conversation.providerId === provider) {
        setConversation(previous => previous ?? reply.value.conversation)
      }
    }, () => undefined)
    return () => { mounted = false }
  }, [bridge, paperId, provider, conversationId])

  useEffect(() => {
    if (conversationId === undefined || bridge === undefined) return
    let mounted = true
    let reading = false
    let refreshPending = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const generation = selectionGeneration.current
    const read = async (): Promise<void> => {
      reading = true
      const afterSeq = currentView.current.seq
      const reply = await bridge.request('paper.readEvents', { paperId, request: { conversationId, afterSeq, limit: 128 } })
        .catch(() => undefined)
      if (!mounted || generation !== selectionGeneration.current) return
      let more = false
      if (reply?.ok === true) {
        const next = foldEvents(reply.value.reset === true ? EMPTY_VIEW : currentView.current, reply.value.events)
        currentView.current = next
        setView(next)
        more = reply.value.nextCursor !== null
        if (reply.value.events.some(({ event }) => event.type === 'sidebar.result' || event.type === 'sidebar.action')) changed()
      }
      reading = false
      const again = more || refreshPending
      refreshPending = false
      timer = setTimeout(() => { void read() }, again ? 0 : 500)
    }
    refreshEvents.current = (id) => {
      if (id !== conversationId || generation !== selectionGeneration.current) return
      if (reading) {
        refreshPending = true
        return
      }
      clearTimeout(timer)
      void read()
    }
    void read()
    return () => {
      mounted = false
      clearTimeout(timer)
      refreshEvents.current = undefined
    }
  }, [bridge, paperId, conversationId, changed])

  useEffect(() => {
    if (visible && !lastVisible.current) {
      refreshAvailability.current?.()
      if (conversationId !== undefined) refreshEvents.current?.(conversationId)
    }
    lastVisible.current = visible
  }, [visible, conversationId])

  useEffect(() => {
    if (last?.ended === undefined) return
    setStopping(false)
    if (sent?.turnId !== last.turnId) return
    if (last.error?.code === 'PAPER_DRAFT_CHANGED' || last.error?.code === 'PAPER_DRAFT_PINNED'
      || last.error?.code === 'PAPER_SOURCE_UNAVAILABLE' || last.error?.code === 'PAPER_SOURCE_CHANGED') {
      setPrefill({ ...sent, seq: Date.now() })
      if (last.error.code !== 'PAPER_SOURCE_CHANGED') {
        setFailure(last.error.code === 'PAPER_DRAFT_CHANGED' ? t('paper.draftChanged')
          : last.error.code === 'PAPER_DRAFT_PINNED' ? t('paper.draftPinned') : t('paper.sourceUnavailable'))
      }
    }
    setSent(undefined)
  }, [last, sent, t])

  // Follow the newest output only while the reader is at the end (shared tail, #底座:#60, Max c8ac76c7); showing the
  // panel again counts as new content.
  const tail = useTranscriptTail(scroll, `${view.seq}:${String(visible)}`)

  const choose = (next: Provider, item?: NativeAgentConversation): void => {
    if (sendInProgress.current || sent !== undefined || active !== undefined) return
    if (next === selected && item !== undefined && item.conversationId === conversationId) {
      setMenu(undefined)
      return
    }
    selectionGeneration.current++
    setSelected(next)
    localStorage.setItem('paper-agent-provider:' + paperId, next)
    if (item !== undefined) localStorage.setItem(conversationPreference(paperId, item.providerId), item.conversationId)
    setConversation(item)
    currentView.current = EMPTY_VIEW
    setView(EMPTY_VIEW)
    setSettings(undefined)
    setMenuStatus('idle')
    setChoices([])
    setPrefill(undefined)
    setMenu(undefined)
    setFailure(undefined)
    setCopyCheck(undefined)
    setStopping(false)
  }

  const loadHistory = async (): Promise<void> => {
    const answer = await bridge?.request('paper.conversations.list', { paperId }).catch(() => undefined)
    if (answer?.ok === true) setHistory(answer.value)
  }

  const openProviders = (): void => {
    if (menu === 'providers') { setMenu(undefined); return }
    setMenu('providers')
  }

  const loadSettings = async (refresh?: 'check' | 'refresh'): Promise<boolean> => {
    if (provider === undefined || bridge === undefined) return false
    const generation = selectionGeneration.current
    if (catalog === undefined) setMenuStatus('loading')
    const target = conversationId === undefined ? { providerId: provider } : { conversationId }
    const reply = await bridge.request('paper.draftConfig.catalog', { paperId, request: {
      ...target, exact: true, ...(refresh === undefined ? {} : { revalidate: refresh }),
    } }).catch(() => undefined)
    if (generation !== selectionGeneration.current) return false
    if (reply?.ok === true && reply.value !== null) setSettings(reply.value.options)
    setMenuStatus(reply?.ok === true ? 'ready' : 'failed')
    return reply?.ok === true
  }

  const guarded = (isDangerous: boolean, label: string, apply: (confirmed: boolean) => void): void => {
    if (isDangerous) setDanger({ label, apply: () => { apply(true) } })
    else apply(false)
  }

  const saveChoice = (option: NativeAgentConfigOption, choice: { id: string; label: string; dangerous?: boolean }): void => {
    guarded(choice.dangerous === true, choiceText(option.category, choice, t, provider).label, (confirmed) => {
      if (conversationId === undefined) {
        setChoices(previous => [...previous.filter(item => item.key !== option.key), { key: option.key, value: choice.id, confirmed }])
      } else {
        void bridge?.request('paper.setConfig', {
          paperId, request: { conversationId, key: option.key, value: choice.id, confirmed },
        }).then((reply) => { if (!reply.ok) setFailure(t('paper.actionFailed')) }, () => { setFailure(t('paper.actionFailed')) })
      }
    })
  }

  const cycleMode = useModeCycle(displayedConfig, conversationId ?? selected, saveChoice)

  const send = async (text: string, context: SendContext = { issueIds: [] }): Promise<boolean> => {
    if (bridge === undefined || provider === undefined || active !== undefined || sendInProgress.current || sent !== undefined) return false
    if (blocked !== undefined || copyHeld) return false
    sendInProgress.current = true
    setSending(true)
    setFailure(undefined)
    try {
      const expectedDraft = await prepareDraft()
      if (expectedDraft === undefined) return false
      let conversation = conversationId
      if (conversation === undefined) {
        const created = await bridge.request('paper.conversations.create', {
          paperId, providerId: provider, clientRequestId: requestId(),
        })
        if (!created.ok) throw new Error(created.error.code)
        conversation = created.value.conversationId
        setConversation(created.value)
        localStorage.setItem(conversationPreference(paperId, provider), conversation)
      }
      for (const choice of choices) {
        const reply = await bridge.request('paper.setConfig', { paperId, request: { conversationId: conversation, ...choice } })
        if (!reply.ok) throw new Error(reply.error.code)
      }
      const reply = await bridge.request('paper.prompt', { paperId, request: {
        conversationId: conversation, clientRequestId: requestId(), text, expectedDraft, issueIds: context.issueIds,
        ...(context.editRequested === true ? { editRequested: true } : {}),
        ...(context.reviewAfter === true ? { reviewAfter: true } : {}),
      } })
      if (!reply.ok) throw new Error(reply.error.code)
      setSent({ ...context, turnId: reply.value.turnId, text })
      refreshEvents.current?.(conversation)
      setChoices([])
      setPrefill(undefined)
      return true
    } catch {
      setFailure(t('paper.actionFailed'))
      return false
    } finally {
      sendInProgress.current = false
      setSending(false)
    }
  }

  useEffect(() => {
    if (!visible || request === undefined || consumed.current === request.seq) return
    consumed.current = request.seq
    if (provider === undefined) return
    if (!request.send) {
      setPrefill(request)
      return
    }
    const context: SendContext = {
      issueIds: request.issueIds, editRequested: true, ...(request.issueIds.length === 0 ? {} : { reviewAfter: true }),
    }
    void send(request.text, context).then((sent) => { if (!sent) setPrefill({ ...request, ...context }) })
  })

  const stop = (): void => {
    if (last === undefined || conversationId === undefined || active === 'finalizing') return
    const turnId = last.turnId as NativeAgentTurnId
    setStopping(true)
    void bridge?.request('paper.cancel', { paperId, request: { conversationId, turnId } }).then((reply) => {
      if (!reply.ok) setStopping(false)
    }, () => { setStopping(false) })
  }

  const answer = (optionId: string): void => {
    if (permission === undefined || conversationId === undefined) return
    const option = permission.options.find(candidate => candidate.id === optionId)
    guarded(option?.dangerous === true, option?.label ?? optionId, (confirmed) => {
      void bridge?.request('paper.respondPermission', { paperId, request: { conversationId,
        requestId: permission.requestId, optionId, confirmed } }).then((reply) => {
        refreshEvents.current?.(conversationId)
        if (!reply.ok) setFailure(t('paper.actionFailed'))
      }, () => { setFailure(t('paper.actionFailed')) })
    })
  }

  const renderTurn = (turn: TurnView): ReactNode => {
    if (conversationId === undefined || bridge === undefined) return null
    if (turn.error?.code === 'PAPER_SOURCE_CHANGED') {
      return <div className={css.notice}>
        {t('paper.originalChanged')} <button type="button" onClick={checkOriginal}>{t('paper.checkOriginal')}</button>
      </div>
    }
    const result = turn.sidebarResult
    if (result === undefined) return null
    if (result.status === 'refused') {
      if (result.reason === 'reap_unverified') {
        if (turn.turnId !== last?.turnId || sent !== undefined && sent.turnId !== turn.turnId) {
          return turn.ended?.reason === 'completed' ? null : <div className={css.notice}>{t('paper.refused')}</div>
        }
        if (copyState === 'released') return <div role="status" className={css.copyReady}>{t('paper.copyReady')}</div>
        const message = copyState === 'occupied' ? 'paper.copyStillOccupied'
          : turn.ended?.reason === 'completed' ? 'paper.copyCleanupPending' : 'paper.copyOccupied'
        return <div role="status" className={css.notice}>
          {t(message)}{' '}
          <button type="button" className={css.noticeLink} disabled={copyState === 'checking'} onClick={() => {
            const generation = selectionGeneration.current
            setCopyCheck({ turnId: turn.turnId, state: 'checking' })
            void bridge.request('paper.recheck', { paperId, request: { conversationId } }).catch(() => undefined).then((reply) => {
              if (generation === selectionGeneration.current) {
                setCopyCheck({ turnId: turn.turnId, state: reply?.ok === true ? 'released' : 'occupied' })
              }
            })
          }}>{t(copyState === 'occupied' ? 'paper.recheckAgain' : 'paper.recheck')}</button>
        </div>
      }
      return <div className={css.notice}>
        {result.reason === 'original_changed' ? <>
          {t('paper.originalChanged')} <button type="button" onClick={checkOriginal}>{t('paper.checkOriginal')}</button>
        </> : t(result.reason === 'stale_draft' ? 'paper.draftChanged' : 'paper.refused')}
      </div>
    }
    const dismiss = async (actionId: string): Promise<void> => {
      const reply = await bridge.request('paper.action.dismiss', { paperId, request: { conversationId, actionId } })
      if (!reply.ok) setFailure(t('paper.actionFailed'))
      else refreshEvents.current?.(conversationId)
    }
    const confirm = async (action: NativeAgentSidebarAction, choice?: NativeAgentSidebarReviewChoice) => {
      const reply = await bridge.request('paper.action.confirm', { paperId, request: {
        conversationId, actionId: action.id, ...(choice === undefined ? {} : { choice }),
      } })
      if (!reply.ok) return { status: 'failed' as const }
      refreshEvents.current?.(conversationId)
      return reply.value
    }
    const retry = result.retryEdit
    const originalText = turn.userText
    return <>
      {result.cardIds.map(id => <div key={id} className={css.result}>{renderCard(id)}</div>)}
      {result.skipped > 0 && <div className={css.notice}>
        {result.skipped === 1 ? t('paper.skippedOne') : t('paper.skipped', { n: result.skipped })}
        {result.skippedReasons?.map((reason) => {
          const key = reason === 'before_mismatch' || reason === 'unknown_target' ? 'paper.skipUnmatched'
            : reason === 'overlap' || reason === 'ambiguous' ? 'paper.skipAmbiguous'
              : reason === 'no_change' ? 'paper.noChanges' : reason === 'limit' ? 'paper.skipLimit' : undefined
          return key === undefined ? null : <div key={reason}>{t(key)}</div>
        })}
      </div>}
      {retry !== undefined && originalText !== undefined && (
        <InlineRetryNotice message={t('paper.editNoChanges', { name })} retryLabel={t('paper.retryEdit')}
          disabled={sending || sent !== undefined || active !== undefined}
          onRetry={() => { setPrefill({ ...retry, text: originalText, editRequested: true, seq: Date.now() }) }} />
      )}
      {result.actions.map((action) => {
        const state = turn.sidebarActions?.[action.id]
        return <div className={css.result} key={action.id}>
          {action.kind === 'review' ? renderReview({
            action, state, confirm: choice => confirm(action, choice), dismiss: () => dismiss(action.id),
          })
            : state?.status === 'applied' ? t('paper.applied') : state?.status === 'dismissed' ? null : <>
              <p>{action.reason}</p>
              <button type="button" onClick={() => {
                void confirm(action).then((answer) => { if (answer.status !== 'applied') setFailure(t('paper.actionFailed')) },
                  () => { setFailure(t('paper.actionFailed')) })
              }}>{t('paper.confirmIssue')}</button>
              <button type="button" onClick={() => { void dismiss(action.id).catch(() => { setFailure(t('paper.actionFailed')) }) }}>
                {t('paper.dismiss')}
              </button>
            </>}
        </div>
      })}
    </>
  }

  if (bridge === undefined || capable?.length === 0) return visible ? children : null
  const modelMenus: DraftMenus = {
    status: menuStatus, applying: false,
    onOpen: () => { void loadSettings() },
    onRetry: () => { void loadSettings() },
  }
  const chooseProvider = (candidate: NativeAgentProvider): void => { choose(candidate) }
  return <div className={css.root} data-pp-paper-agent>
    <div className={css.toolbar}>
      <AgentDropdown open={visible && menu === 'providers'} onClose={() => { setMenu(undefined) }} side="bottom" align="start"
        anchor={<button type="button" className={css.providerTrigger} onClick={openProviders}
          aria-haspopup="menu" aria-expanded={menu === 'providers'}>
          {provider === undefined ? <span className={css.apiBadge} aria-hidden>{t('paper.api.short')}</span>
            : <ProviderIcon providerId={provider} size={16} dark={dark} />}
          {name}<IconChevronDownOutlineRegular size={12} aria-hidden />
        </button>}>
        <button type="button" className={css.menuRow} role="menuitemradio"
          aria-checked={provider === undefined} onClick={() => { choose('api') }}>
          <span className={css.apiBadge} aria-hidden>{t('paper.api.short')}</span>
          <span className={css.providerText}>{t('paper.api')}
            <small>{apiModel === undefined ? t('paper.apiConfigured') : t('paper.apiModel', { model: apiModel })}</small>
          </span>
        </button>
        <div className={css.group}>{t('paper.native')}</div>
        {providers.map((candidate) => {
          const pending = capable === undefined
          const supported = capable?.includes(candidate) === true
          return <Tooltip key={candidate} label={t('paper.codebuddyUnavailable')} disabled={pending || supported} side="left" portal>
            <button type="button" className={css.menuRow} role="menuitemradio" aria-checked={provider === candidate}
              aria-label={PROVIDER_NAMES[candidate]} aria-disabled={!supported}
              onClick={() => { if (supported) chooseProvider(candidate) }}>
              <ProviderIcon providerId={candidate} size={16} dark={dark} />
              <span className={css.providerText}>
                {PROVIDER_NAMES[candidate]}<small>{pending || supported ? statusLine(statuses[candidate], t).text : t('paper.unavailable')}</small>
              </span>
            </button>
          </Tooltip>
        })}
      </AgentDropdown>
      <AgentDropdown open={visible && menu === 'history'} onClose={() => { setMenu(undefined) }} side="bottom"
        anchor={<Tooltip label={t('paper.history')} side="bottom" portal disabled={menu === 'history'}>
          <button type="button" aria-label={t('paper.history')}
            aria-expanded={menu === 'history'} onClick={() => {
              setMenu(menu === 'history' ? undefined : 'history')
              void loadHistory()
            }}>◷</button>
        </Tooltip>}>
        {providers.map((candidate) => {
          const items = history.filter(item => item.providerId === candidate)
          return items.length === 0 ? null : <div key={candidate}>
            <div className={css.group}>{PROVIDER_NAMES[candidate]}</div>
            {items.map(item => <button type="button" className={css.menuRow} key={item.conversationId} role="menuitem"
              onClick={() => { choose(item.providerId, item) }}>
              <span className={css.historyTitle}>{item.title}</span>
              <time dateTime={new Date(item.updatedAt).toISOString()} className={css.historyTime}>
                {relativeTime(item.updatedAt, Date.now(), t)}
              </time>
            </button>)}
          </div>
        })}
      </AgentDropdown>
      <Tooltip label={t('paper.new')} side="bottom" portal>
        <button type="button" disabled={provider === undefined || sending || active !== undefined || sent !== undefined}
          aria-label={t('paper.new')} onClick={() => {
            if (provider !== undefined) localStorage.removeItem(conversationPreference(paperId, provider))
            choose(selected)
          }}>＋</button>
      </Tooltip>
    </div>
    {provider === undefined ? children : <>
      <div className={css.transcript} ref={scroll} onScroll={tail.onScroll} data-pp-transcript-scroll="">
        <Transcript paper view={view} providerId={provider} agent={name} dark={dark} markdown={markdownLabels(ct)}
          t={t} ct={ct} stopRequested={stopping} busyNotice={false} onDismissBusy={() => {}} renderTurn={renderTurn} />
        <div ref={tail.spacer} data-pp-tail-spacer="" aria-hidden="true" />
        {/* 「回到底部」 rides the transcript's bottom edge, centred in the panel (Max 87604fd9). */}
        {tail.away && <div className={css.toBottom}><ScrollToBottomButton label={t('transcript.toBottom')} onClick={tail.toBottom} /></div>}
      </div>
      {active === 'finalizing' && <div role="status" className={css.notice}>{t('paper.finalizing')}</div>}
      {failure !== undefined && <div role="status" className={css.notice}>{failure}</div>}
      {blocked === 'source_unavailable' && <div ref={sourceBar} role="status" className={css.blockNotice} data-tone="warn">
        <IconWarningTriangleOutlineRegular size={16} aria-hidden />
        <span>{t('paper.sourceUnavailable')}</span>
        <Tooltip label={t('paper.sourceReason')} side="top" align="end" openOnClick portal placeAgainst={sourceBar}>
          <button type="button" className={css.noticeLink}>{t('paper.why')}</button>
        </Tooltip>
      </div>}
      {blocked !== undefined && blocked !== 'source_unavailable' && <div role="status" className={css.blockNotice}>
        <IconInfoOutlineRegular size={16} aria-hidden />
        {/* The link goes on its own line under the words, so a long sentence keeps the bar's width (Max 4ca630c9 #2). */}
        <span className={css.noticeBody}>
          <span>{draftReturn === undefined ? t('paper.draftPinned')
            : t(draftReturn.pinned ? 'paper.draftPinnedVersion' : 'paper.readOnlyVersion', { v: draftReturn.version })}</span>
          {draftReturn !== undefined && <button type="button" className={css.noticeLink} onClick={draftReturn.go}>
            {t('paper.returnToDraft', { v: draftReturn.version })}
          </button>}
        </span>
      </div>}
      {/* The composer's place: a card that has just arrived where the send button was is guarded by the slot. */}
      <ComposerSlot card={!stopping ? permission?.requestId ?? question?.requestId : undefined}>
        {permission !== undefined && !stopping ? permission.planText === undefined
          ? <ApprovalCard request={permission} tool={view.tools[permission.toolId]} agent={name} compact
            diffLabels={diffBlockLabels(ct)} t={t} onStop={stop} onAnswer={answer} />
          : <PlanCard request={permission} agent={name} markdown={markdownLabels(ct)} t={t} onStop={stop} onAnswer={answer} />
          : question !== undefined && !stopping
            ? <QuestionCard request={question} agent={name} t={t} onStop={stop} onAnswer={(answer) => {
              if (conversationId !== undefined) void bridge.request('paper.respondInput', { paperId, request: {
                conversationId, requestId: question.requestId, answer,
              } }).then((reply) => {
                refreshEvents.current?.(conversationId)
                if (!reply.ok) setFailure(t('paper.actionFailed'))
              }, () => { setFailure(t('paper.actionFailed')) })
            }} />
            : <Composer hero={false} mode={active === 'finalizing' ? 'finalizing'
              : stopping ? 'stopping' : active !== undefined ? 'stop' : 'send'}
            busy={sending || (sent !== undefined && active === undefined)} hold={blocked !== undefined || copyHeld}
            dark={dark} planMode={inPlanMode(displayedConfig)} prefill={prefill} input={composerInput}
            placeholder={t('composer.placeholder', { name })} onSend={text => send(text, prefill)} onStop={stop} onShiftTab={cycleMode} t={t}
            // The narrow panel keeps model and mode on one line: the model shortens, the mode stays whole and at the
            // narrowest keeps only its shield (Max #底座:#60 e8e03d2e, 62f01eca).
            under={<ComposerControlRow
              model={<ModelPicker config={displayedConfig} agent={name} providerId={provider} draft={modelMenus}
                onPick={saveChoice} headerLoadingOnly
                onRefresh={manual => loadSettings(manual ? 'refresh' : 'check')} t={t} />}
              fixed={<ModePicker config={displayedConfig} agent={name} providerId={provider} draft={modelMenus}
                hasModeCycleShortcut={cycleMode !== undefined} onPick={saveChoice} t={t} />} />} />}
      </ComposerSlot>
      {danger !== undefined && <DangerDialog choice={danger.label} agent={name} t={t}
        onCancel={() => { setDanger(undefined) }} onConfirm={() => { setDanger(undefined); danger.apply() }} />}
    </>}
  </div>
}
