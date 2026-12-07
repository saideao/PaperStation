/** Read a saved Chat from the Code Agent list without attaching its original Session. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject, type UIEvent } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRenderFactories, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { MarkdownText } from '@deepseek-ai/dsh-client-ui-primitives'
import type { NativeAgentLegacyHistory, NativeAgentWorkspaceConversation } from './contract.ts'
import type { NativeController } from './controller.ts'
import { markdownLabels } from './labels.ts'
import { LegacySessionBar, type LegacyBarInjected } from './LegacyBar.tsx'
import { PROVIDER_NAMES } from './ProviderIcon.tsx'
import layout from './AgentPage.module.css'
import transcript from './Transcript.module.css'
import css from './LegacyBar.module.css'

export type LegacyHistoryRow = Extract<NativeAgentWorkspaceConversation, { kind: 'legacy' }>

/** The row in the sidebar and the read-only Host operation it can use. */
export interface LegacyHistoryInjected extends LegacyBarInjected {
  readonly hooks: { readonly readOnlyChat: ObservableSnapshot<LegacyHistoryRow | undefined> }
  readonly readLegacy: NativeController['readLegacy']
  readonly conversationT: () => TranslateNS<'conversation'>
}

type Props = InjectFace<LegacyHistoryInjected> & PropsLocale<'paperpanelNativeAgents'> & PropsRenderFactories

/** Render only the selected stored conversation and discard outstanding reads on navigation. */
export function LegacyHistoryPage({ useReadOnlyChat, ...props }: Props): ReactNode {
  const row = useReadOnlyChat(value => value)
  if (row === undefined) return null
  return <LegacyHistory key={row.sessionId} row={row} {...props} />
}

/** Read newest-first into either the read-only page or the continued conversation scrollport. */
export function useLegacyTranscript(
  sessionId: string | undefined, readLegacy: NativeController['readLegacy'], scroll: RefObject<HTMLDivElement>,
) {
  const [loaded, setLoaded] = useState<{ sessionId: string; history: NativeAgentLegacyHistory | null }>()
  const history = loaded?.sessionId === sessionId ? loaded?.history : undefined
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [failedOlder, setFailedOlder] = useState(false)
  const anchor = useRef<{ top: number; height: number } | 'latest' | undefined>(undefined)
  const epoch = useRef(0)
  const loading = useRef(false)
  useEffect(() => {
    if (sessionId === undefined) return
    const current = epoch.current
    setLoadingOlder(false)
    setFailedOlder(false)
    void readLegacy(sessionId).then((reply) => {
      if (current !== epoch.current) return
      anchor.current = 'latest'
      setLoaded({ sessionId, history: reply.ok ? reply.value : null })
    }, () => {
      if (current === epoch.current) setLoaded({ sessionId, history: null })
    })
    return () => { epoch.current++; loading.current = false; anchor.current = undefined }
  }, [readLegacy, sessionId])

  useLayoutEffect(() => {
    const element = scroll.current
    const previous = anchor.current
    if (history === undefined || element === null || previous === undefined) return
    element.scrollTop = previous === 'latest' ? element.scrollHeight : previous.top + element.scrollHeight - previous.height
    anchor.current = undefined
    loading.current = false
  }, [history, scroll])

  function loadOlder(): void {
    if (sessionId === undefined || history?.older === undefined || loading.current) return
    const current = epoch.current
    const visible = history
    loading.current = true
    setLoadingOlder(true)
    setFailedOlder(false)
    void (async () => {
      let applied = false
      try {
        const reply = await readLegacy(sessionId, visible.older)
        if (current !== epoch.current) return
        if (!reply.ok) {
          setFailedOlder(true)
          return
        }
        const element = scroll.current
        if (element !== null) anchor.current = { top: element.scrollTop, height: element.scrollHeight }
        setLoaded({ sessionId, history: {
          ...reply.value,
          messages: [...reply.value.messages, ...visible.messages],
          ...(reply.value.replay === undefined ? {} : { replay: [...reply.value.replay, ...(visible.replay ?? [])] }),
        } })
        applied = element !== null
      } catch {
        if (current === epoch.current) setFailedOlder(true)
      } finally {
        if (current === epoch.current) {
          if (!applied) loading.current = false
          setLoadingOlder(false)
        }
      }
    })()
  }

  function onScroll(event: UIEvent<HTMLDivElement>): void {
    const element = event.currentTarget
    if (!failedOlder && element.clientHeight > 0 && element.scrollHeight > element.clientHeight && element.scrollTop <= 96) loadOlder()
  }

  return { history, loadingOlder, failedOlder, loadOlder, onScroll }
}

export function LegacyTranscript({
  paging, sessionId, markdown, renderFactorySlot, t,
}: PropsLocale<'paperpanelNativeAgents'> & Partial<PropsRenderFactories> & {
  paging: ReturnType<typeof useLegacyTranscript>
  sessionId: string
  markdown: ReturnType<typeof markdownLabels>
}): ReactNode {
  const { history, loadingOlder, failedOlder, loadOlder } = paging
  return (
    <div className={`${transcript.root} ${css.historyTranscript}`} data-pp-legacy-transcript>
      {history === undefined && <p role="status" className={css.historyStatus}>{t('history.loading')}</p>}
      {history !== undefined && history?.replay === undefined && !history?.messages.length
        && <p role="status" className={css.historyStatus}>{t('legacy.unreadable')}</p>}
      {history?.older !== undefined && (
        <div className={css.historyPager}>
          <button type="button" disabled={loadingOlder} onClick={loadOlder}>{t(loadingOlder ? 'history.loading' : 'history.more')}</button>
          {failedOlder && <span role="status">{t('legacy.moreUnavailable')}</span>}
        </div>
      )}
      {history?.messages.map((message) => {
        const names = message.attachments.map((filename, index) =>
          <div key={index} className={transcript.userAttachment}>{filename}</div>)
        return message.role === 'user' ? (
          <div key={message.seq} className={`${transcript.userRow} ${css.historyUser}`}>
            <div className={transcript.bubble}>{names}{message.text}</div>
          </div>
        ) : (
          <div key={message.seq} className={`${transcript.turn} ${css.historyReply}`}>
            {renderFactorySlot?.('conversation.chat.palSpeaker', { seed: `${sessionId}:${message.seq}`, aiTag: t('ai.tag') })}
            {names}
            {message.text !== '' && <div className={transcript.text}><MarkdownText text={message.text} labels={markdown} /></div>}
          </div>
        )
      })}
    </div>
  )
}

function LegacyHistory({ row, readLegacy, continueLegacy, newSession, conversationT, renderFactorySlot, t }: Omit<Props, 'useReadOnlyChat'> & {
  row: LegacyHistoryRow
}): ReactNode {
  const scroll = useRef<HTMLDivElement>(null)
  const paging = useLegacyTranscript(row.sessionId, readLegacy, scroll)
  const { history } = paging
  const hasHistory = !!history?.messages.length
  return (
    <div className={layout.root} data-pp-legacy-history>
      <div className={layout.top}><span className={layout.title}>{row.title || PROVIDER_NAMES[row.providerId]}</span></div>
      <div ref={scroll} className={`${layout.scroll} ${css.historyScroll}`} aria-busy={history === undefined || paging.loadingOlder}
        onScroll={paging.onScroll} data-empty-history={!hasHistory || undefined}>
        <div className={layout.column}>
          <LegacyTranscript paging={paging} sessionId={row.sessionId} markdown={markdownLabels(conversationT())}
            renderFactorySlot={renderFactorySlot} t={t} />
        </div>
      </div>
      <LegacySessionBar sessionId={row.sessionId} providerId={row.providerId}
        model={history?.model} hasHistory={hasHistory} continueLegacy={continueLegacy} newSession={newSession} t={t} />
    </div>
  )
}
