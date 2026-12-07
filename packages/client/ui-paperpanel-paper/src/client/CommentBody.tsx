/**
 * One review comment's details and actions, shared by the board's detail column and 阅读's expanded cards (owner
 * points 2 / 4 / 6, Max restore-v1 1d and 2c, the old app): the quote with 「在阅读里看 ↗」, why it matters, the
 * reviewer's concern, what only the author can provide, the suggested direction and the concrete changes; then the
 * bar: 已处理, 决定, 一键修改 / 按需修改 / 问助手 and copy.
 */
import { useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { CheckboxInput, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { IssueDecision, ReviewIssue } from './papers-bridge.ts'
import { PaperSelect } from './PaperSelect.tsx'
import css from './CommentBody.module.css'

type T = PropsLocale<'paperpanelPaper'>['t']

/** What a comment asks of the assistant (Kai aaa8c218): 一键修改 fix · 按需修改 revise (with the author's note) · 问助手 ask. */
export type AssistKind = 'ask' | 'fix' | 'revise'

/** Category ids the review presets use, shown by a short name. */
export const CATEGORIES = ['claims_evidence', 'methods_experiments', 'related_work_citations', 'writing_structure', 'typo', 'taste',
  'format_anonymity'] as const

/**
 * Paper text as the interface shows it: combining marks the interface font draws as boxes are dropped (p⃗ → p) after
 * composing what composes (é stays). Only for showing: the stored quote is left alone (the reading view finds it on the
 * page) and copying gives the original (Kai 91f89eb4 / 3ae1f78c).
 * @returns the text to show.
 */
export function shownText(text: string): string {
  return text.normalize('NFC').replace(/\p{M}/gu, '')
}

/** @returns a category's short name (an unknown id as it is). */
export function categoryName(id: string, t: T): string {
  return (CATEGORIES as readonly string[]).includes(id) ? t(`category.${id as typeof CATEGORIES[number]}`) : id
}

/** @returns 「严重」 / 「重要」 / 「润色」 for P0 / P1 / P2. */
export function levelName(level: string, t: T): string {
  return level === 'P0' ? t('level.P0') : level === 'P1' ? t('level.P1') : t('level.P2')
}

/** The severity dot (P colour). */
export function LevelDot({ level }: { readonly level: string }): ReactNode {
  return <span className={clsx(css.dot, level === 'P0' ? css.p0 : level === 'P1' ? css.p1 : css.p2)} aria-hidden="true" />
}

/** 「● P0 · 严重」 */
export function LevelLine({ level, t }: { readonly level: string } & PropsLocale<'paperpanelPaper'>): ReactNode {
  return <span className={css.level}><LevelDot level={level} />{`${level} · ${levelName(level, t)}`}</span>
}

/** Props of the sections. */
export interface CommentSectionsProps extends PropsLocale<'paperpanelPaper'> {
  readonly comment: ReviewIssue
  /** On a carried review: the version the quote was taken from (named when the passage has changed). */
  readonly quotedVersion?: number | undefined
  /** 「在阅读里看 ↗」 / 「在 PDF 里看 ↗」 under the quote. */
  readonly onViewQuote?: (() => void) | undefined
  readonly viewLabel?: string | undefined
}

/**
 * The comment's content, top to bottom as in the old app.
 * @param props - the comment and the quote's link.
 * @returns the sections.
 */
export function CommentSections({ comment, quotedVersion, onViewQuote, viewLabel, t }: CommentSectionsProps): ReactNode {
  const quote = shownText(comment.quote?.exact ?? '')
  return (
    <div className={css.sections}>
      {quote !== '' && (
        <section>
          <p className={css.label}>
            {comment.passage_changed === true && quotedVersion !== undefined ? t('board.quoteFrom', { n: quotedVersion }) : t('board.quote')}
          </p>
          <div className={css.quoteCard}>
            {/* The highlight takes the comment's level colour, as on the pages (Max 4554c15e). */}
            <p className={css.quote}><mark className={css.quoteMark} data-level={comment.severity}>{quote}</mark></p>
            {onViewQuote !== undefined && (
              <button type="button" className={css.link} onClick={onViewQuote}>{viewLabel ?? t('board.viewInRead')}</button>
            )}
          </div>
        </section>
      )}
      {comment.why !== undefined && comment.why !== '' && (
        <section>
          <p className={css.label}>{t('comment.why')}</p>
          <p className={css.body}>{comment.why}</p>
        </section>
      )}
      {comment.attack !== undefined && comment.attack !== '' && (
        <p className={css.body}><b>{t('comment.attack')}</b>{comment.attack}</p>
      )}
      {comment.needs_author !== undefined && comment.needs_author !== '' && (
        <p className={css.needs}>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
            <circle cx="8" cy="8" r="6.3" /><path d="M8 4.8v3.6M8 10.8h.01" strokeLinecap="round" />
          </svg>
          <span>{comment.needs_author}</span>
        </p>
      )}
      {comment.suggestion !== undefined && comment.suggestion !== '' && (
        <section>
          <p className={css.label}>{t('comment.suggestion')}</p>
          <p className={css.body}>{comment.suggestion}</p>
        </section>
      )}
      {comment.proposed_edits !== undefined && comment.proposed_edits.length > 0 && (
        <section>
          <p className={css.label}>{t('comment.edits')}</p>
          {comment.proposed_edits.map(edit => (
            <div key={edit.id} className={css.edit}>
              {edit.where_hint !== undefined && edit.where_hint !== '' && <p className={css.where}>{edit.where_hint}</p>}
              <p className={css.del}>{shownText(edit.before)}</p>
              {edit.after !== '' && <p className={css.ins}>{edit.after}</p>}
              {/* The fallback when the change cannot be made as written (Kai ac9900f4). */}
              {edit.note !== undefined && edit.note !== '' && <p className={css.where}>{edit.note}</p>}
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

/** Props of the action bar. */
export interface CommentActionsProps extends PropsLocale<'paperpanelPaper'> {
  /** The copy icon sits elsewhere (beside 问这条 on the board, Max 4554c15e). */
  readonly noCopy?: boolean
  readonly comment: ReviewIssue
  readonly onHandled: (handled: boolean) => void
  readonly onDecision?: ((decision: IssueDecision) => void) | undefined
  /** 一键修改 (fix), 按需修改 (revise with the author's note), 问助手 (ask): the assistant on this comment. */
  readonly onAssist?: ((kind: AssistKind, note?: string) => void) | undefined
}

/**
 * The bar under a comment: 已处理 and 决定 on the left; 一键修改 (ink while not handled), 按需修改, 问助手 and copy
 * on the right. Without concrete changes 一键修改 reads 让助手改 (the same request).
 * @param props - the comment and its actions.
 * @returns the bar.
 */
export function CommentActions({ comment, onHandled, onDecision, onAssist, noCopy = false, t }: CommentActionsProps): ReactNode {
  const handled = comment.handled === true
  // 按需修改 opens a box in place, above the bar (Max 8b2b69a6): the author says how; 发给助手 sends it with the comment.
  const [writing, setWriting] = useState(false)
  const [note, setNote] = useState('')
  const send = (): void => {
    const text = note.trim()
    if (text === '' || onAssist === undefined) return
    onAssist('revise', text)
    setWriting(false)
    setNote('')
  }
  const decidable = onDecision !== undefined
  return (
    <>
      {writing && (
        <div className={css.compose}>
          <textarea className={css.composeInput} rows={3} autoFocus value={note} placeholder={t('comment.onDemandPlaceholder')}
            onChange={(event) => { setNote(event.target.value) }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); send() }
              if (event.key === 'Escape') { event.stopPropagation(); setWriting(false) }
            }} />
          <div className={css.composeActions}>
            <button type="button" className={css.action} onClick={() => { setWriting(false) }}>{t('source.cancel')}</button>
            <button type="button" className={clsx(css.action, css.primary)} disabled={note.trim() === ''} onClick={send}>
              {t('comment.sendToAssistant')}
            </button>
          </div>
        </div>
      )}
      <div className={css.bar}>
        <label className={css.check}>
          <CheckboxInput checked={handled} onChange={onHandled} />
          {t('board.state.handled')}
        </label>
        {/* Our own dropdown (Max #底座:#115); undecidable, it stays hoverable for its reason and never opens. */}
        <PaperSelect label={t('comment.decision')} value={comment.decision ?? 'undecided'}
          unavailable={decidable ? undefined : t('review.soon')}
          options={(['undecided', 'accept', 'reject', 'later'] as const).map(value => ({ id: value, label: t(`decision.${value}`) }))}
          onChange={(value) => { onDecision?.(value as IssueDecision) }} />
        <span className={css.spacer} />
        <button type="button" className={clsx(css.action, !handled && css.primary)} disabled={onAssist === undefined}
          onClick={() => { onAssist?.('fix') }}>
          {comment.proposed_edits !== undefined && comment.proposed_edits.length > 0 ? t('comment.oneClick') : t('comment.letAssistant')}
        </button>
        <button type="button" className={css.action} disabled={onAssist === undefined} aria-expanded={writing}
          onClick={() => { setWriting(value => !value) }}>
          {t('comment.onDemand')}
        </button>
        <button type="button" className={css.textAction} disabled={onAssist === undefined} onClick={() => { onAssist?.('ask') }}>
          {t('board.action.ask')}
        </button>
        {!noCopy && <CopyButton comment={comment} t={t} />}
      </div>
    </>
  )
}

/**
 * Copy a comment: its title, the quote as written in the paper (so it can be searched for there, Kai 3ae1f78c), why
 * it matters, the reviewer's challenge and the fix.
 * @param props - the comment.
 * @returns the icon button.
 */
export function CopyButton({ comment, t }: { readonly comment: ReviewIssue } & PropsLocale<'paperpanelPaper'>): ReactNode {
  const copy = (): void => {
    const text = [comment.title, comment.quote?.exact, comment.why, comment.attack, comment.suggestion].filter(Boolean).join('\n\n')
    void navigator.clipboard.writeText(text).catch((error: unknown) => { console.warn('[paper] copy failed', error) })
  }
  return (
    <Tooltip label={t('comment.copy')} side="top" portal>
      <button type="button" className={css.icon} aria-label={t('comment.copy')} onClick={copy}>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
        </svg>
      </button>
    </Tooltip>
  )
}
