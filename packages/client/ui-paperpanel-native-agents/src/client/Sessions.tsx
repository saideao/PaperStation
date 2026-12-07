/**
 * An agent's sessions in a folder (Max v1.1 section 6): the three latest on the new-chat page with 「全部 N 个 ›」, and
 * the whole paged list in a dialog (also from the agent menu's 「历史会话…」). Each row: title, when and how many
 * messages, and where it came from — 终端 (yellow 「终端 · 正在用」 while a terminal still has it), or PaperStation.
 * Nothing shows when the agent cannot list sessions (CodeBuddy, Max 7a28c618) or has none here.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { MenuSurface } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { NativeAgentHistoryEntry } from './contract.ts'
import type { HistoryState } from './controller.ts'
import { relativeTime } from './format.ts'
import css from './Sessions.module.css'

type T = TranslateNS<'paperpanelNativeAgents'>

/** One session row. */
function SessionRow({ entry, now, onOpen, t }: { entry: NativeAgentHistoryEntry; now: number; onOpen: () => void; t: T }): ReactNode {
  const when = relativeTime(entry.updatedAt, now, t)
  const meta = entry.messageCount === undefined ? when : `${when} · ${t('history.count', { n: entry.messageCount })}`
  const origin = entry.origin === 'terminal' ? entry.externalBusy === true ? t('history.terminalBusy') : t('history.terminal')
    : entry.origin === 'paperstation' ? t('history.paperstation') : undefined
  return (
    <button type="button" className={css.row} onClick={onOpen} data-pp-agent-history={entry.id}>
      <span className={css.text}>
        <span className={css.title}>{entry.title}</span>
        <span className={css.meta}>{meta}</span>
      </span>
      {origin !== undefined && <span className={css.origin} data-busy={entry.externalBusy === true || undefined}>{origin}</span>}
    </button>
  )
}

/**
 * The latest few sessions on the new-chat page.
 * @param props - the loaded list, the heading, open and show-all callbacks, the dictionary.
 * @returns the block, or nothing.
 */
export function RecentSessions({ history, heading, onOpen, onAll, t }: {
  history: HistoryState | undefined
  heading: string
  onOpen: (entry: NativeAgentHistoryEntry) => void
  onAll: () => void
  t: T
}): ReactNode {
  if (history === undefined || !history.available || history.entries.length === 0) return null
  const now = Date.now()
  const more = history.nextCursor !== null || history.entries.length > 3
  return (
    <section className={css.recent} data-pp-agent-recent>
      <div className={css.head}>
        <span className={css.heading}>{heading}</span>
        {more && (
          <button type="button" className={css.all} onClick={onAll}>
            {history.nextCursor === null ? t('history.all', { n: history.entries.length }) : t('history.allMore')} ›
          </button>
        )}
      </div>
      {history.entries.slice(0, 3).map(entry => (
        <SessionRow key={entry.id} entry={entry} now={now} onOpen={() => { onOpen(entry) }} t={t} />
      ))}
    </section>
  )
}

/**
 * The whole list, in a dialog over the page.
 * @param props - the list, the title, open/more/close callbacks and the dictionary.
 * @returns the dialog.
 */
export function SessionsDialog({ history, title, empty, onOpen, onMore, onClose, t }: {
  history: HistoryState | undefined
  title: string
  empty: string
  onOpen: (entry: NativeAgentHistoryEntry) => void
  onMore: () => void
  onClose: () => void
  t: T
}): ReactNode {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    root.current?.focus()
    const escape = (event: KeyboardEvent): void => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('keydown', escape) }
  }, [onClose])
  const now = Date.now()
  const entries = history?.entries ?? []
  return (
    <div
      className={css.backdrop}
      data-window-drag-exclude
      onPointerDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <MenuSurface ref={root} className={css.dialog} role="dialog" aria-label={title} tabIndex={-1} data-pp-agent-history-dialog>
        <div className={css.dialogHead}>
          <span className={css.dialogTitle}>{title}</span>
          <button type="button" className={css.close} onClick={onClose}>{t('history.close')}</button>
        </div>
        <div className={css.list}>
          {entries.map(entry => <SessionRow key={entry.id} entry={entry} now={now} onOpen={() => { onOpen(entry) }} t={t} />)}
          {history?.loading === true && <div className={css.note}>{t('history.loading')}</div>}
          {history?.loading !== true && entries.length === 0 && <div className={css.note}>{empty}</div>}
          {history?.loading !== true && history?.nextCursor !== null && history?.nextCursor !== undefined && (
            <button type="button" className={css.more} onClick={onMore}>{t('history.more')}</button>
          )}
        </div>
      </MenuSurface>
    </div>
  )
}
