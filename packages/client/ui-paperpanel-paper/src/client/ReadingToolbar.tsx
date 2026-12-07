/**
 * The reading toolbar (owner point 7, Max restore-v1 2a, the old app's Read view): page 「‹ [1] / 20 ›」 with jump,
 * the legend 「● P0 ● P1 ● P2 ● 我的标注」 whose entries switch that kind of highlight on and off, and on the right the
 * zoom as a small dropdown with 适合宽度.
 */
import { useEffect, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { ZoomBar } from './ZoomBar.tsx'
import type { ReadingZoom } from './use-reading-zoom.ts'
import { ReviewerAvatar } from './reviewers.tsx'
import { MarkAvatar, type ReviewerMark } from './ImportedSide.tsx'
import css from './ReadingToolbar.module.css'

/** Kinds of highlight the legend names. */
export const LEGEND = ['P0', 'P1', 'P2', 'note'] as const
export type LegendKind = typeof LEGEND[number]

/** Props of the toolbar. */
export interface ReadingToolbarProps extends PropsLocale<'paperpanelPaper'> {
  readonly page: number
  readonly pages: number
  readonly onPage: (page: number) => void
  readonly hidden: ReadonlySet<LegendKind>
  readonly onToggle: (kind: LegendKind) => void
  /** 按审稿人看: 「(2) 审稿人 2 ×」 left of the legend; × goes back to the merge. */
  readonly reviewer?: number | undefined
  readonly onClearReviewer?: (() => void) | undefined
  readonly zoom: ReadingZoom
  /** 导入意见 shown: the legend names its reviewers instead of P0–P2 (「我的标注」 stays), Max 39a9325e. */
  readonly importLegend?: readonly ReviewerMark[] | undefined
  /** At the right end, after the zoom: the narrow page's side-panel switch. */
  readonly trailing?: ReactNode
}

/**
 * @param props - the page, the legend's state and the zoom.
 * @returns the toolbar.
 */
export function ReadingToolbar(props: ReadingToolbarProps): ReactNode {
  const { page, pages, onPage, hidden, onToggle, zoom, reviewer, onClearReviewer, importLegend, trailing, t } = props
  const [typed, setTyped] = useState(String(page))
  useEffect(() => { setTyped(String(page)) }, [page])
  const go = (value: number): void => { if (pages > 0) onPage(Math.min(pages, Math.max(1, Math.round(value)))) }
  // Under 400px wide the legend folds into a 「图例」 button (Max 4060248e); its list opens below it.
  const [legendOpen, setLegendOpen] = useState(false)
  const name = (kind: LegendKind): string => (kind === 'note' ? t('reading.legendNote') : kind)
  return (
    <div className={css.bar} role="toolbar" aria-label={t('reading.toolbar')}>
      <div className={css.pager}>
        <button type="button" className={css.icon} aria-label={t('reading.prev')} disabled={page <= 1} onClick={() => { go(page - 1) }}>
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden="true"><path d="m7.5 3-3 3 3 3" /></svg>
        </button>
        <input className={css.pageInput} aria-label={t('reading.page')} inputMode="numeric" value={typed}
          onChange={(event) => { setTyped(event.target.value) }}
          onBlur={() => { setTyped(String(page)) }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            const value = Number(typed)
            if (Number.isFinite(value)) go(value)
            event.currentTarget.blur()
          }} />
        <span className={css.total}>{`/ ${pages}`}</span>
        {/* Narrow (under 560px): 「1 / 6」 as text, no field. */}
        <span className={css.pageText}>{`${page} / ${pages}`}</span>
        <button type="button" className={css.icon} aria-label={t('reading.next')} disabled={page >= pages} onClick={() => { go(page + 1) }}>
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
            strokeLinejoin="round" aria-hidden="true"><path d="m4.5 3 3 3-3 3" /></svg>
        </button>
      </div>
      {reviewer !== undefined && (
        <span className={css.reviewer}>
          <ReviewerAvatar index={reviewer} small />
          {t('team.reviewer', { n: reviewer })}
          <Tooltip label={t('crossBoard.back')} side="bottom" portal>
            <button type="button" className={css.reviewerClear} aria-label={t('crossBoard.back')} onClick={onClearReviewer}>
              <svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
                aria-hidden="true"><path d="m3 3 6 6M9 3 3 9" /></svg>
            </button>
          </Tooltip>
        </span>
      )}
      <button type="button" className={css.legendToggle} aria-expanded={legendOpen} onClick={() => { setLegendOpen(open => !open) }}>
        {t('reading.legend')}
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden="true"><path d="m3 4.5 3 3 3-3" /></svg>
      </button>
      <div className={css.legend} data-open={legendOpen || undefined}>
        {importLegend?.map((mark) => {
          // One kind per tone: the reviewer's colour (or ink), shown or hidden on the pages.
          const kind = `imp-${mark.tone}` as LegendKind
          return (
            <Tooltip key={mark.alias} label={`${mark.alias} · ${hidden.has(kind) ? t('reading.legendShow') : t('reading.legendHide')}`}
              side="bottom" portal>
              <button type="button" aria-pressed={!hidden.has(kind)} aria-label={mark.alias}
                className={clsx(css.key, hidden.has(kind) && css.keyOff)} onClick={() => { onToggle(kind) }}>
                <MarkAvatar mark={mark} t={t} named />
                <span className={css.keyText}>{mark.alias}</span>
              </button>
            </Tooltip>
          )
        })}
        {(importLegend === undefined ? LEGEND : (['note'] as const)).map(kind => (
          <Tooltip key={kind} label={`${name(kind)} · ${hidden.has(kind) ? t('reading.legendShow') : t('reading.legendHide')}`}
            side="bottom" portal>
            <button type="button" aria-pressed={!hidden.has(kind)} aria-label={name(kind)}
              className={clsx(css.key, hidden.has(kind) && css.keyOff)} onClick={() => { onToggle(kind) }}>
              <span className={clsx(css.dot, css[`dot${kind}`])} aria-hidden="true" />
              <span className={css.keyText}>{name(kind)}</span>
            </button>
          </Tooltip>
        ))}
      </div>
      <div className={css.spacer} />
      <ZoomBar inline mode={zoom.mode} percent={zoom.percent} onZoom={(mode) => { zoom.zoomTo(mode) }} onIn={zoom.zoomIn}
        onOut={zoom.zoomOut} t={t} />
      {trailing}
    </div>
  )
}
