/**
 * The cross review's parts of the overview (Max cross-review-v2 3): the reviewers' avatar cards under the AC's
 * summary (each one's score out of 10, how many comments, 「—」 and 「没有审完」 for one that stopped; a click looks at
 * that reviewer's own review), the coverage table when someone did not finish (only the sections not everyone read;
 * ✓ / ◐ / —, a light amber row where nobody read it; who had the typo duty and how far), and each reviewer's dot
 * beside a dimension's bar.
 */
import { useState, type CSSProperties, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { CrossCoverage, CrossReviewerInfo } from './papers-bridge.ts'
import { ReviewerAvatar, reviewerColor } from './reviewers.tsx'
import css from './CrossOverview.module.css'

/** @returns a reviewer's number from its alias (「审稿人 2」 → 2), 0 when it has none. */
export function aliasIndex(alias: string): number {
  return Number(/(\d+)\s*$/u.exec(alias)?.[1] ?? 0)
}

/** @returns the average of the dimension scores on a 10 scale, one decimal; undefined without scores. */
export function tenPoint(scores: CrossReviewerInfo['scores']): number | undefined {
  const usable = (scores ?? []).map(item => ({ score: item.score, max: item.max ?? 5 })).filter(item => item.max > 0)
  if (usable.length === 0) return undefined
  return Math.round(usable.reduce((sum, item) => sum + item.score / item.max * 10, 0) / usable.length * 10) / 10
}

/**
 * The row of reviewer cards.
 * @param props - the reviewers, model names and what a click does.
 * @returns the cards.
 */
export function ReviewerCards({ reviewers, labelOf, onPick, t }: {
  readonly reviewers: readonly CrossReviewerInfo[]
  readonly labelOf: (provider: string, model: string) => string
  /** Look at this reviewer's own review; the cards are plain until that view exists. */
  readonly onPick?: ((index: number) => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  return (
    <div className={css.cards}>
      {reviewers.map((reviewer) => {
        const finished = reviewer.status === 'done'
        const score = finished ? tenPoint(reviewer.scores) : undefined
        const body = (
          <>
            <span className={css.cardHead}>
              <ReviewerAvatar index={reviewer.index} />
              <span className={css.cardName}>{t('team.reviewer', { n: reviewer.index })}</span>
            </span>
            <span className={css.cardModel}>{labelOf(reviewer.provider, reviewer.model)}</span>
            <span className={css.cardScore}>{score === undefined ? '—' : score.toFixed(1)}</span>
            <span className={css.cardCount}>{finished ? t('crossOverview.raised', { n: reviewer.issueCount }) : t('crossOverview.unfinished')}</span>
          </>
        )
        return onPick === undefined
          ? <div key={reviewer.index} className={css.card}>{body}</div>
          : <button key={reviewer.index} type="button" className={clsx(css.card, css.cardButton)} onClick={() => { onPick(reviewer.index) }}>{body}</button>
      })}
    </div>
  )
}

/**
 * 「● 审稿覆盖 · 有 1 位审稿人没审完」: folded unless a section went unread.
 * @param props - the coverage table.
 * @returns the block, or nothing when every reviewer finished.
 */
export function CoverageTable({ coverage, t }: { readonly coverage: CrossCoverage } & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [open, setOpen] = useState(coverage.unread.length > 0)
  const unfinished = coverage.reviewers.filter(reviewer => !reviewer.finished).length
  if (coverage.complete || unfinished === 0) return null
  const numberOf = (item: { readonly reviewer?: number; readonly alias: string }): number => item.reviewer ?? aliasIndex(item.alias)
  const columns = coverage.reviewers.map(reviewer => ({ index: numberOf(reviewer), alias: reviewer.alias }))
  const rows = coverage.rows.filter(row => row.cells.some(cell => cell.state !== 'read'))
  const typo = coverage.typo
  return (
    <section className={css.coverage}>
      <button type="button" className={css.coverageHead} aria-expanded={open} onClick={() => { setOpen(value => !value) }}>
        <span className={css.amberDot} aria-hidden="true" />
        <span className={css.coverageTitle}>{t('crossOverview.coverage', { n: unfinished })}</span>
        <span className={css.spacer} />
        <span className={css.toggle}>{open ? t('overview.collapse') : t('overview.expand')}</span>
      </button>
      {open && (
        <>
          <table className={css.table}>
            <thead>
              <tr>
                <th className={css.sectionCell} />
                {columns.map(column => (
                  <th key={column.index} className={css.markCell}><ReviewerAvatar index={column.index} small label={column.alias} /></th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const nobody = coverage.unread.includes(row.section)
                return (
                  <tr key={row.section} className={clsx(nobody && css.rowUnread)}>
                    <td className={css.sectionCell}>{row.title}</td>
                    {columns.map((column) => {
                      const state = row.cells.find(cell => numberOf(cell) === column.index)?.state ?? 'unread'
                      return (
                        <td key={column.index} className={clsx(css.markCell, state === 'unread' && css.markNone)}>
                          {state === 'partial'
                            ? (
                              <Tooltip side="top" portal
                                label={`${t('team.reviewer', { n: column.index })} · ${row.title} · ${t('crossOverview.partial')}`}>
                                <span>◐</span>
                              </Tooltip>
                            )
                            : state === 'read' ? '✓' : '—'}
                        </td>
                      )
                    })}
                    <td className={css.rowNote}>{nobody ? t('crossOverview.nobody') : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className={css.legend}>{t('crossOverview.legend')}</p>
          {typo !== undefined && (
            <p className={css.legend}>
              <ReviewerAvatar index={numberOf(typo)} small />
              {typo.finished || typo.through === undefined
                ? t('crossOverview.typoAll', { who: typo.alias })
                : t('crossOverview.typoThrough', { who: typo.alias, through: typo.through.title })}
            </p>
          )}
        </>
      )}
    </section>
  )
}

/**
 * Each reviewer's score for one dimension: small dots in the reviewers' colours, the number on hover.
 * @param props - the dimension and the reviewers.
 * @returns the dots.
 */
export function DimensionDots({ dim, reviewers, fixed = false, t }: {
  readonly dim: string
  readonly reviewers: readonly CrossReviewerInfo[]
  /**
   * The fixed dimensions (Max 71aec017): every reviewer keeps a slot in panel order; one who did not score it or did not
   * finish gets a dashed hollow dot, so the others do not shift.
   */
  readonly fixed?: boolean
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  if (fixed) {
    const panel = [...reviewers].sort((a, b) => a.index - b.index)
    return (
      <span className={css.dots}>
        {panel.map((reviewer) => {
          const item = reviewer.scores?.find(score => score.dim === dim)
          const who = t('team.reviewer', { n: reviewer.index })
          return item === undefined
            ? (
              <Tooltip key={reviewer.index} side="top" portal
                label={reviewer.status === 'done' ? t('crossOverview.dimNotScored', { who }) : t('crossOverview.dimUnfinished', { who })}>
                <span className={clsx(css.dotMark, css.dotEmpty)}
                  style={{ '--pp-dot-fill': reviewerColor(reviewer.index) } as CSSProperties} />
              </Tooltip>
            )
            : (
              <Tooltip key={reviewer.index} label={t('crossOverview.dimScore', { who, score: item.score })} side="top" portal>
                <span className={css.dotMark} style={{ '--pp-dot-fill': reviewerColor(reviewer.index) } as CSSProperties} />
              </Tooltip>
            )
        })}
      </span>
    )
  }
  const marks = reviewers.flatMap((reviewer) => {
    const item = reviewer.scores?.find(score => score.dim === dim)
    return item === undefined ? [] : [{ index: reviewer.index, score: item.score }]
  })
  if (marks.length === 0) return <span className={css.dots} />
  return (
    <span className={css.dots}>
      {marks.map(mark => (
        <Tooltip key={mark.index} side="top" portal
          label={t('crossOverview.dimScore', { who: t('team.reviewer', { n: mark.index }), score: mark.score })}>
          <span className={css.dotMark} style={{ '--pp-dot-fill': reviewerColor(mark.index) } as CSSProperties} />
        </Tooltip>
      ))}
    </span>
  )
}
