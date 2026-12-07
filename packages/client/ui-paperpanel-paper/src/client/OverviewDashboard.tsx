/**
 * The overview's progress dashboard (owner point 10, Max restore-v1 3, the skill's summary): 「投稿前必须改的几件事」
 * numbered 01–04, each with its comments (R01 …) leading to the board; then four number cards — comments by level,
 * handled with a thin bar, claims against evidence, and typos by kind (Max 54d98323).
 */
import { useEffect, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { listComments, type ReviewIssue, type ReviewSummary } from './papers-bridge.ts'
import { visibleComments } from './comments.ts'
import { withoutCommentIds } from './place.tsx'
import { agreementOf } from './CrossBoard.tsx'
import css from './OverviewDashboard.module.css'

const TYPO_KINDS = ['spelling', 'grammar', 'punctuation', 'case', 'number', 'reference', 'other'] as const
const VERDICTS = ['supported', 'overstated', 'mismatched', 'unsupported'] as const

/** Props of the dashboard. */
export interface OverviewDashboardProps extends PropsLocale<'paperpanelPaper'> {
  readonly review: ReviewSummary
  readonly folder: string
  readonly revisionId: string
  /** An R-number: that comment on the board. */
  readonly onOpenComment?: ((id: string) => void) | undefined
}

/**
 * @param props - the review and where its comments are.
 * @returns the must-fix list and the four cards.
 */
export function OverviewDashboard({ review, folder, revisionId, onOpenComment, t }: OverviewDashboardProps): ReactNode {
  const [comments, setComments] = useState<readonly ReviewIssue[]>([])
  useEffect(() => {
    let live = true
    void listComments(folder, revisionId).then((value) => { if (live) setComments(visibleComments(value)) }, () => undefined)
    return () => { live = false }
  }, [folder, revisionId, review.id, review.counts.handled])
  const byId = new Map(comments.map(comment => [comment.id, comment]))
  const total = review.counts.total
  const substantive = review.substantiveCounts ?? review.counts
  const isTypo = (comment: ReviewIssue): boolean => comment.category === 'typo' || comment.typo_type !== undefined
  const tally = (value: 'all' | 'split' | 'single'): number =>
    comments.filter(comment => !isTypo(comment) && agreementOf(comment) === value).length
  const agreement = review.cross === undefined ? undefined
    : t('dashboard.agreement', { all: tally('all'), split: tally('split'), single: tally('single') })
  const handled = review.counts.handled
  const done = total === 0 ? 0 : Math.round(handled / total * 100)
  const typos = comments.filter(isTypo)
  const typoKinds = TYPO_KINDS.map(kind => ({ kind, n: typos.filter(comment => (comment.typo_type ?? 'other') === kind).length }))
    .filter(entry => entry.n > 0)
  const mustFix = review.mustFix ?? []
  return (
    <>
      {mustFix.length > 0 && (
        <section className={css.mustFix}>
          <h3 className={css.heading}>{t('dashboard.mustFix')}</h3>
          <ol className={css.mustList}>
            {mustFix.map((item, index) => (
              <li key={index} className={css.mustItem}>
                <span className={css.mustNumber}>{String(index + 1).padStart(2, '0')}</span>
                <span className={css.mustText}>
                  {withoutCommentIds(item.point)}
                  {/* The comments it rests on, by level dot and title — no numbers for authors (Max ab402841); two at most. */}
                  <span className={css.refs}>
                    {item.issue_ids.flatMap(id => byId.get(id) ?? []).slice(0, 2).map(comment => (
                      <button key={comment.id} type="button" className={css.ref} disabled={onOpenComment === undefined}
                        onClick={() => { onOpenComment?.(comment.id) }}>
                        <span className={clsx(css.dot, css[`dot${comment.severity}`])} />
                        <span className={css.refTitle}>{comment.title}</span>
                        <span aria-hidden="true">→</span>
                      </button>
                    ))}
                    {item.issue_ids.length > 2 && <span className={css.more}>{t('dashboard.more', { n: item.issue_ids.length - 2 })}</span>}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className={css.cards}>
        <section className={css.card}>
          <p className={css.cardLabel}>{t('dashboard.comments')}</p>
          <p className={css.number}>{substantive.total}</p>
          <p className={css.breakdown}>
            {(['P0', 'P1', 'P2'] as const).map(level => (
              <span key={level} className={css.part}><span className={clsx(css.dot, css[`dot${level}`])} />{`${level} ${substantive[level]}`}</span>
            ))}
          </p>
          {/* Cross review: 「共识 9 · 有分歧 3 · 只有 1 位提 9」 (Max cross-review-v2 3). */}
          {agreement !== undefined && <p className={css.breakdown}>{agreement}</p>}
        </section>
        <section className={css.card}>
          <p className={css.cardLabel}>{t('dashboard.handled')}</p>
          <p className={css.number}>{handled}<span className={css.of}>{` / ${total}`}</span></p>
          <span className={css.bar}><span style={{ width: `${done}%` }} /></span>
          <p className={css.breakdown}>{t('dashboard.done', { n: done })}</p>
        </section>
        <section className={css.card}>
          <p className={css.cardLabel}>{t('dashboard.claims')}</p>
          <p className={css.number}>{review.claims.length}</p>
          <p className={css.breakdown}>
            {review.claims.length === 0 && <span>{t('dashboard.claimsNone')}</span>}
            {VERDICTS.map((verdict) => {
              const n = review.claims.filter(claim => claim.verdict === verdict).length
              return n === 0 ? null : <span key={verdict} className={css.part}><span className={clsx(css.dot, css[`v${verdict}`])} />{`${t(`dashboard.claim.${verdict}`)} ${n}`}</span>
            })}
          </p>
        </section>
        <section className={css.card}>
          <p className={css.cardLabel}>{t('dashboard.typos')}</p>
          <p className={css.number}>{typos.length}</p>
          <p className={css.breakdown}>
            {typos.length === 0 && <span>{t('dashboard.typosNone')}</span>}
            {typoKinds.map(entry => <span key={entry.kind} className={css.part}>{`${t(`typo.${entry.kind}`)} ${entry.n}`}</span>)}
          </p>
        </section>
      </div>
    </>
  )
}
