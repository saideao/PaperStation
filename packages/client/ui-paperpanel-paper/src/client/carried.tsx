/**
 * A version saved since the last review (Kai e0d0cae929, Max f6649ff3): the overview and the board say whose comments
 * these are (「这些意见来自第 1 版 · 第 2 版还没有审过」 with 「审第 2 版」), and each comment says what became of its
 * passage: 「已在第 2 版改过」 when an edit card answered it, else 「这段已改过」 when the words changed. All of it goes
 * away once the new version is reviewed (the service stops sending `carried`).
 */
import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ReviewIssue } from './papers-bridge.ts'
import css from './carried.module.css'

/**
 * @param comment - a comment of a carried review.
 * @param t - locale seat.
 * @returns its note, or undefined.
 */
export function carriedNote(comment: ReviewIssue, t: PropsLocale<'paperpanelPaper'>['t']): string | undefined {
  if (comment.applied_in_revision !== undefined) return t('carried.applied', { n: comment.applied_in_revision.ordinal })
  return comment.passage_changed === true ? t('carried.changed') : undefined
}

/**
 * The grey line over the overview and the board.
 * @param props - the reviewed version, the current one, and the start-review action.
 * @returns the line.
 */
export function CarriedLine({ from, current, onStart, t }: {
  readonly from: number
  readonly current: number
  readonly onStart: (() => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  return (
    <div className={css.line} role="note">
      <span className={css.text}>{t('carried.line', { from, current })}</span>
      <button type="button" className={css.review} disabled={onStart === undefined} onClick={onStart}>
        {t('carried.review', { current })}
      </button>
    </div>
  )
}
