import clsx from 'clsx'
import type { HTMLAttributes, ReactNode } from 'react'
import css from './ComposerCard.module.css'

/**
 * PaperStation: the one-line message card of the Chat page (ui-conversation InputBar `.card.compact`), for composers
 * that live outside ui-conversation — the native Agent pages and the paper sidebar's agent (Max #底座:#52 1d1d3f0a).
 * 「+」 on the left, the text in the middle, send on the right; the text grows upward to ten lines (at most 40% of the
 * window) and then scrolls, the two buttons staying on the bottom line. Focus draws the indigo stroke and soft ring.
 *
 * @param props.leading - the 「+」 (ComposerAddButton).
 * @param props.trailing - send / stop (ComposerSendButton).
 * @param props.children - the text field; give it ComposerCard.inputClassName.
 * @param props.outline - `plan`: the blue plan-mode outline over the card (Claude plan mode).
 */
export function ComposerCard({ leading, trailing, children, outline, className, ...rest }: HTMLAttributes<HTMLDivElement> & {
  leading?: ReactNode
  trailing: ReactNode
  children: ReactNode
  outline?: 'plan' | undefined
}): ReactNode {
  return (
    <div {...rest} className={clsx(css.card, className)} data-outline={outline}>
      <div className={css.leading}>{leading}</div>
      <div className={css.scroll}>{children}</div>
      <div className={css.trailing}>{trailing}</div>
    </div>
  )
}

/** The text field's class: no chrome of its own, the card's font and 24px lines. */
ComposerCard.inputClassName = css.input as string

/** The 「+」: a 28px quiet circle. */
export function ComposerAddButton({ className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>): ReactNode {
  return <button type="button" {...rest} className={clsx(css.add, className)}>{children}</button>
}

/** What the send button shows. */
export type ComposerSendState =
  /** ↑; greyed while there is nothing to send. */
  | 'send'
  /** A message is on its way: full fill, a turning arc. */
  | 'sending'
  /** The agent is running: ■ to stop it. */
  | 'stop'
  /** A stop is on its way: the arc. */
  | 'stopping'
  /** Running but not stoppable now (the edit cards being written): a greyed ■. */
  | 'stop-waiting'

/** Send / stop: a 28px ink circle (the Chat page's, PaperStation fill). */
export function ComposerSendButton({ state, className, disabled, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  state: ComposerSendState
}): ReactNode {
  const turning = state === 'sending' || state === 'stopping'
  return (
    <button type="button" {...rest} className={clsx(css.primary, className)} data-state={state} aria-busy={turning || undefined}
      disabled={disabled === true || turning || state === 'stop-waiting'}>
      {turning ? (
        <svg className={css.spinner} viewBox="0 0 16 16" width="16" height="16" aria-hidden>
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2" />
          <path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      ) : state === 'send' ? (
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 13.5V2.5M3.5 7 8 2.5 12.5 7" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
          <rect x="3" y="3" width="10" height="10" rx="3" fill="currentColor" />
        </svg>
      )}
    </button>
  )
}
