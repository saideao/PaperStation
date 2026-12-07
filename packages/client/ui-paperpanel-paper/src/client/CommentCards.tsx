/**
 * 阅读's comments as cards (owner point 2, Max restore-v1 2c, the old app's second screenshot): collapsed, a card is
 * 「● P0 · 严重」, the title and 「类别 · 第 8 页」 with 问这条 on the right; the selected one opens to the quote
 * (「在 PDF 里看 ↗」), why it matters, the reviewer's concern, what the author must provide, the suggested direction
 * and the action bar. Choosing a card selects and opens it; choosing it again closes it and lets it go.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import clsx from 'clsx'
import { CheckboxInput, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { IssueDecision, ReviewIssue } from './papers-bridge.ts'
import { Place } from './place.tsx'
import { carriedNote } from './carried.tsx'
import { CrossDetail, Raisers } from './CrossBoard.tsx'
import { categoryName, CommentActions, CommentSections, LevelLine, type AssistKind } from './CommentBody.tsx'
import css from './CommentCards.module.css'

/** Props of the cards. */
export interface CommentCardsProps extends PropsLocale<'paperpanelPaper'> {
  readonly comments: readonly ReviewIssue[]
  /** Comments whose quote was found on the pages. */
  readonly placed: ReadonlySet<string>
  readonly selected: string | undefined
  readonly onSelect: (id: string | undefined) => void
  readonly onHandled: (id: string, handled: boolean) => void
  readonly onDecision: (id: string, decision: IssueDecision) => void
  readonly onAssist?: ((id: string, kind: AssistKind, note?: string) => void) | undefined
  /** 「在 PDF 里看 ↗」: bring the comment's highlight into view. */
  readonly onViewQuote: (id: string) => void
  readonly quotedVersion?: number | undefined
  /** Comments whose edit card is accepted but not saved yet: a blue 「已采用，待存版本」 (Max accept-save-v1 2). */
  readonly pendingIds?: readonly string[] | undefined
  readonly native?: {
    readonly agent: string
    readonly selected: readonly string[]
    readonly onToggle: (id: string) => void
    readonly onFix: (id: string) => void
  } | undefined
}

/**
 * @param props - the comments and what can be done with them.
 * @returns the card list.
 */
export function CommentCards(props: CommentCardsProps): ReactNode {
  const { comments, placed, selected, onSelect, onHandled, onDecision, onAssist, onViewQuote, quotedVersion, pendingIds, native, t } = props
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selected === undefined) return
    root.current?.querySelector<HTMLElement>(`[data-comment-id="${CSS.escape(selected)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return (
    <div ref={root} className={css.list} data-native-selection={Boolean(native?.selected.length) || undefined}>
      {comments.map((comment) => {
        const open = comment.id === selected
        const note = carriedNote(comment, t)
        return (
          <article key={comment.id} data-comment-id={comment.id}
            className={clsx(css.card, open && css.open, comment.applied_in_revision !== undefined && css.revised)}>
            <div className={css.head}>
              <button type="button" className={css.toggle} aria-expanded={open} onClick={() => { onSelect(open ? undefined : comment.id) }}>
                {/* Already revised as it suggested (Max ea2559cb): a grey-green 「已改」 beside the P level. */}
                {comment.applied_in_revision === undefined && pendingIds?.includes(comment.id) === true ? (
                  <span className={css.levelRow}>
                    <LevelLine level={comment.severity} t={t} />
                    <span className={css.pending}>{t('comments.pending')}</span>
                  </span>
                ) : comment.applied_in_revision === undefined
                  ? <LevelLine level={comment.severity} t={t} />
                  : (
                    <span className={css.levelRow}>
                      <LevelLine level={comment.severity} t={t} />
                      <Tooltip label={t('mark.applied', { n: comment.applied_in_revision.ordinal })} side="top" portal>
                        <span className={css.applied}>{t('comments.applied')}</span>
                      </Tooltip>
                    </span>
                  )}
                <span className={clsx(css.title, comment.decision === 'reject'
                  ? css.dim
                  : comment.handled === true && comment.applied_in_revision === undefined && css.done)}>
                  {comment.title}
                </span>
                <span className={css.meta}>
                  <span>{categoryName(comment.category, t)}</span>
                  {comment.location_hint !== undefined && <><span aria-hidden="true">·</span><Place text={comment.location_hint} className={css.place} /></>}
                  {!placed.has(comment.id) && <span>· {t('comments.unlocated')}</span>}
                  {note !== undefined && <span>· {note}</span>}
                  {/* Cross review: who raised it, at the end of the line (Max cross-review-v2 6). */}
                  <span className={css.metaSpacer} />
                  <Raisers comment={comment} small max={3} t={t} />
                </span>
              </button>
              <div className={native === undefined ? undefined : css.nativeControls}>
                {native !== undefined && <CheckboxInput className={css.nativeCheckbox} checked={native.selected.includes(comment.id)}
                  aria-label={t('native.pickIssue', { title: comment.title })} onChange={() => { native.onToggle(comment.id) }} />}
                {onAssist !== undefined && (
                  <button type="button" className={css.ask} onClick={() => { onAssist(comment.id, 'ask') }}>
                    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
                      <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" strokeLinejoin="round" />
                    </svg>
                    {t('comment.askThis')}
                  </button>
                )}
                {native !== undefined && (
                  <Tooltip label={t('native.fixHint', { agent: native.agent })} side="left" portal>
                    <button type="button" className={css.ask} onClick={() => { native.onFix(comment.id) }}>
                      {t('native.fixThis')}
                    </button>
                  </Tooltip>
                )}
              </div>
            </div>
            {open && (
              <div className={css.body}>
                <CommentSections comment={comment} quotedVersion={quotedVersion} t={t} viewLabel={t('comment.viewInPdf')}
                  onViewQuote={placed.has(comment.id) ? () => { onViewQuote(comment.id) } : undefined} />
                <CrossDetail comment={comment} t={t} />
                <CommentActions comment={comment} t={t} onHandled={(value) => { onHandled(comment.id, value) }}
                  onDecision={(value) => { onDecision(comment.id, value) }}
                  onAssist={onAssist === undefined ? undefined : (kind, note) => { onAssist(comment.id, kind, note) }} />
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
