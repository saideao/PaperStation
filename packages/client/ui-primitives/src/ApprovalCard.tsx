/**
 * The approval card Chat, the Code Agent page and the paper sidebar share (Cindy #底座:#65 2bbd87ac, Max 4475be1d,
 * v1.1 section 3): the waiting strip with the turn's stop, a plain-words title, the agent's reason in grey under it, the
 * command or change in its own area, then the buttons, Esc refusing and ↵ allowing. It stays within the footer seat's
 * approval limit (ui-theme base.css, Max #底座:#60 3687f0b3); past it only the detail scrolls, with a fade at the cut.
 * Each caller turns its request into these parts and keeps its own answer channel.
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import { Button } from './Button.tsx'
import { StateDot } from './StateDot.tsx'
import { Tooltip } from './Tooltip.tsx'
import css from './ApprovalCard.module.css'

/** One button on the card. */
export interface ApprovalCardAction {
  readonly id: string
  readonly label: string
  /** `reject`: the outline button with red words (refusing is not destructive); `outline`; `primary`. */
  readonly look: 'reject' | 'outline' | 'primary'
  /** The key that takes this action, shown as a keycap: Esc refuses, ↵ allows. */
  readonly hotkey?: 'Escape' | 'Enter' | undefined
  /** A note on hover (and focus), when the label needs one. */
  readonly tooltip?: string | undefined
}

/** What a caller puts on the card. */
export interface ApprovalCardProps {
  /** One request: a new key resets the card and focuses it. */
  readonly requestKey: string
  /** 「等你确认」 / "Waiting for you". */
  readonly waiting: string
  /** The strip's 「停止本轮」, when the turn can be stopped from here. */
  readonly stop?: { readonly label: string; readonly onStop: () => void | Promise<void> } | undefined
  /** In plain words, never an internal id or a sandbox mode: 「PaperStation 想运行命令」. */
  readonly title: ReactNode
  /** Tags after the title (a risk, a warning). */
  readonly badges?: ReactNode
  /** Who asks, above the title (an application's icon and name). */
  readonly subject?: ReactNode
  /** The agent's reason, grey under the title: two lines at most, the whole of it on hover. */
  readonly reason?: ReactNode
  /** The command or the change; it scrolls within the card past the limit. */
  readonly detail?: ReactNode
  /** `command`: the command's own block; `content`: a block that brings its own look (a diff). */
  readonly detailKind?: 'command' | 'content'
  /** The scrolling detail's accessible name. */
  readonly detailLabel?: string | undefined
  /** The line left of the buttons (what an allowance covers). */
  readonly note?: ReactNode
  readonly actions: readonly ApprovalCardAction[]
  /** Answer with an action; a rejected promise lets the card be answered again while the caller still can. */
  readonly onAction: (id: string) => void | Promise<void>
  /** Whether the request still takes an answer (a promise that failed after it ended keeps the card done). */
  readonly canAnswer?: (() => boolean) | undefined
  /** Narrow (the sidebar): the note gives way to the buttons. */
  readonly compact?: boolean | undefined
  /** Identity attributes for the caller's tests and selectors. */
  readonly data?: Readonly<Record<`data-${string}`, string>> | undefined
  /** The caller's placement of the card in its seat (the space kept under it). */
  readonly className?: string | undefined
}

const approvalKeycap = { Escape: 'Esc', Enter: '↵' } as const

/**
 * The approval card.
 * @param props - the request's parts, its actions and the answer callback.
 * @returns the card, reset for each request.
 */
export function ApprovalCard(props: ApprovalCardProps): ReactNode {
  return <ApprovalFlow key={props.requestKey} {...props} />
}

function ApprovalFlow({
  waiting, stop, title, badges, subject, reason, detail, detailKind = 'command', detailLabel, note, actions, onAction,
  canAnswer = () => true, compact = false, data, className,
}: ApprovalCardProps): ReactNode {
  const [answered, setAnswered] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const active = useRef(true)
  const waitingAnswer = useRef(false)
  const composing = useRef(false)
  const compositionEnded = useRef(false)
  useEffect(() => {
    active.current = true
    root.current?.focus()
    return () => { active.current = false }
  }, [])
  const settle = (send: () => void | Promise<void>): void => {
    if (waitingAnswer.current || !canAnswer()) return
    waitingAnswer.current = true
    setAnswered(true)
    const reopen = (): void => {
      if (!active.current || !canAnswer()) return
      waitingAnswer.current = false
      setAnswered(false)
    }
    // At once, as the click or key that asked; a promise that fails lets the card be answered again.
    let sent: void | Promise<void>
    try { sent = send() } catch { reopen(); return }
    if (sent instanceof Promise) sent.catch(reopen)
  }
  const take = (action: ApprovalCardAction | undefined): void => {
    if (action !== undefined) settle(() => onAction(action.id))
    else if (stop !== undefined) settle(stop.onStop)
  }
  const keydown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    const element = event.target as Element
    if (event.defaultPrevented || !event.currentTarget.contains(document.activeElement)
      || element.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !== null) return
    if (event.key === 'Enter' && element !== event.currentTarget && element.closest('button, a[href], [role="button"]') !== null) return
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    event.stopPropagation()
    // oxlint-disable-next-line typescript/no-deprecated -- IME 229 covers engines without isComposing.
    if (event.repeat || composing.current || compositionEnded.current || event.nativeEvent.isComposing || event.keyCode === 229) return
    take(actions.find(action => action.hotkey === event.key))
  }
  return (
    <div ref={root} className={clsx(css.root, className)} tabIndex={-1} aria-busy={answered} {...data}
      onKeyDown={keydown}
      onKeyUpCapture={() => { compositionEnded.current = false }}
      onCompositionStartCapture={() => { composing.current = true }}
      onCompositionEndCapture={() => { composing.current = false; compositionEnded.current = true }}>
      <div className={css.card} data-approval-card="">
        <div className={css.strip} data-approval-strip="">
          <StateDot state={answered ? 'ongoing' : 'warning'} />
          <span className={css.stripText}>{waiting}</span>
          {stop !== undefined && (
            <button type="button" className={css.stop} disabled={answered} onClick={() => { settle(stop.onStop) }}>
              {stop.label}
            </button>
          )}
        </div>
        <div className={css.body} data-approval-body="">
          {subject !== undefined && <div className={css.subject}>{subject}</div>}
          <div className={css.headline} data-approval-heading="">{title}{badges}</div>
          {typeof reason !== 'string' ? reason : reason !== '' && (
            <Tooltip label={reason} side="top" portal onlyWhenClipped>
              <p className={css.reason} data-approval-reason="">{reason}</p>
            </Tooltip>
          )}
          {detail !== undefined && detail !== null && (
            <Detail kind={detailKind} label={detailLabel}>{detail}</Detail>
          )}
        </div>
        <div className={css.actionRow}>
          {!compact && note !== undefined && <span className={css.note}>{note}</span>}
          {actions.map((action) => {
            const button = (
              <Button key={action.id} variant={action.look === 'primary' ? 'primary' : 'outline'}
                className={action.look === 'reject' ? css.reject : undefined} disabled={answered}
                data-approval-action={action.id}
                onClick={() => { take(action) }}>
                {action.label}
                {/* The keycap is a visual hint; the button's name stays its words. */}
                {action.hotkey !== undefined && <kbd className={css.key} aria-hidden="true">{approvalKeycap[action.hotkey]}</kbd>}
              </Button>
            )
            return action.tooltip === undefined ? button
              : <Tooltip key={action.id} label={action.tooltip} side="top" portal>{button}</Tooltip>
          })}
        </div>
      </div>
    </div>
  )
}

/** The command or change: scrolls within the card past its limit, with a fade where it is cut (Max 4475be1d). */
function Detail({ kind, label, children }: { kind: 'command' | 'content'; label: string | undefined; children: ReactNode }): ReactNode {
  const box = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  useLayoutEffect(() => {
    const element = box.current
    if (element === null) return
    const measure = (): void => { setMore(element.scrollHeight - element.scrollTop - element.clientHeight > 1) }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [])
  return (
    <div ref={box} className={clsx(kind === 'command' ? css.command : css.content)} data-approval-scroll=""
      data-more={more || undefined} tabIndex={0} role="group" aria-label={label}
      onScroll={(event) => {
        const element = event.currentTarget
        setMore(element.scrollHeight - element.scrollTop - element.clientHeight > 1)
      }}>
      {children}
    </div>
  )
}
