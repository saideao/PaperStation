/**
 * The zoom bar floating at the bottom of the pages (Max 40f14a23): 「− 100% + ｜ 适合宽度」; the percent opens a
 * menu of 适合宽度, 适合整页 and the steps.
 */
import { useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { MenuSurface, useDismissOnOutsidePointer, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEPS, type ZoomMode } from './zoom.ts'
import css from './ZoomBar.module.css'

/** Props of the zoom bar. */
export interface ZoomBarProps extends PropsLocale<'paperpanelPaper'> {
  readonly mode: ZoomMode
  readonly percent: number
  readonly onZoom: (mode: ZoomMode) => void
  readonly onIn: () => void
  readonly onOut: () => void
  /** In the reading toolbar (Max restore-v1 2a): just 「82% ▾」 and 适合宽度, the menu opening downwards. */
  readonly inline?: boolean
}

/**
 * @param props - the zoom and its actions.
 * @returns the bar.
 */
export function ZoomBar({ mode, percent, onZoom, onIn, onOut, inline = false, t }: ZoomBarProps): ReactNode {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useDismissOnOutsidePointer(root, open, setOpen)
  const choose = (next: ZoomMode): void => { onZoom(next); setOpen(false) }
  const shown = Math.round(percent)
  // The first zoom (fit width up to 125%) counts as 适合宽度 (Max 9a26a6fa).
  const fitting = mode === 'fit-width' || mode === 'auto'
  const item = (checked: boolean, label: string, next: ZoomMode, key?: number) => (
    <button key={key} type="button" role="menuitemradio" aria-checked={checked} className={css.item} onClick={() => { choose(next) }}>
      <span className={css.check} aria-hidden="true">{checked && (
        <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
          strokeLinejoin="round"><path d="m2.5 6.5 2.5 2.5 4.5-5" /></svg>
      )}</span>
      {label}
    </button>
  )
  return (
    <div ref={root} className={inline ? css.inline : css.bar} role="toolbar" aria-label={t('zoom.label')}
      onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false) } }}>
      {!inline && <button type="button" className={css.icon} aria-label={t('zoom.out')} disabled={percent <= ZOOM_MIN} onClick={onOut}>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 6h7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
      </button>}
      <button type="button" className={clsx(css.percent, inline && css.percentInline)} aria-haspopup="menu" aria-expanded={open}
        onClick={() => { setOpen(value => !value) }}>
        {`${shown}%`}
        {inline && <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
          strokeLinejoin="round" aria-hidden="true"><path d="m3 4.5 3 3 3-3" /></svg>}
      </button>
      {!inline && <button type="button" className={css.icon} aria-label={t('zoom.in')} disabled={percent >= ZOOM_MAX} onClick={onIn}>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M2.5 6h7M6 2.5v7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>}
      {!inline && <span className={css.divider} aria-hidden="true" />}
      <Tooltip label={t('zoom.fitWidth')} side={inline ? 'bottom' : 'top'} portal>
        <button type="button" className={clsx(css.fit, fitting && css.fitOn)} aria-pressed={fitting} aria-label={t('zoom.fitWidth')}
          onClick={() => { onZoom('fit-width') }}>
          <span className={css.fitText}>{t('zoom.fitWidth')}</span>
          {/* The reading toolbar under 560px shows 适合宽度 as this icon (Max 4060248e). */}
          <svg className={css.fitIcon} viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 3v10M14 3v10M5 8h6M7 6 5 8l2 2M9 6l2 2-2 2" /></svg>
        </button>
      </Tooltip>
      {open && (
        <MenuSurface compact role="menu" className={clsx(css.menu, inline && css.menuDown)}>
          {item(fitting, t('zoom.fitWidth'), 'fit-width')}
          {item(mode === 'fit-page', t('zoom.fitPage'), 'fit-page')}
          <div role="separator" className={css.separator} />
          {ZOOM_STEPS.map(step => item(mode === step, `${step}%`, step, step))}
        </MenuSurface>
      )}
    </div>
  )
}
