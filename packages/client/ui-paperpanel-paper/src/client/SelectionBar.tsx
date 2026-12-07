/**
 * The small bar over selected text on the pages (Max 40f14a23): 「问助手」 and 「复制」, 8px above the selection (below
 * it when the selection is near the top). A click elsewhere or Esc takes the selection, and the bar, away.
 */
import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import css from './SelectionBar.module.css'

/** Bar height plus its 8px gap: room needed above the selection. */
const ABOVE = 28 + 8

/** Props of the selection bar. */
export interface SelectionBarProps extends PropsLocale<'paperpanelPaper'> {
  /** The selection's bounds, relative to the pages' frame. */
  readonly rect: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
  /** The frame's width, to keep the bar inside it. */
  readonly width: number
  readonly onAsk: () => void
  readonly onCopy: () => void
}

/**
 * @param props - where the selection is and the two actions.
 * @returns the bar.
 */
export function SelectionBar({ rect, width, onAsk, onCopy, t }: SelectionBarProps): ReactNode {
  const below = rect.top < ABOVE + 8
  const centre = Math.min(Math.max((rect.left + rect.right) / 2, 80), Math.max(80, width - 80))
  return (
    <div className={css.bar} role="toolbar" aria-label={t('selection.label')}
      style={{ left: `${centre}px`, top: below ? `${rect.bottom + 8}px` : `${rect.top - ABOVE}px` }}
      // Keep the selection: a press on the bar must not collapse it before the click lands.
      onPointerDown={(event) => { event.preventDefault() }} onMouseDown={(event) => { event.preventDefault() }}>
      <button type="button" className={css.action} onClick={onAsk}>{t('selection.ask')}</button>
      <span className={css.divider} aria-hidden="true" />
      <button type="button" className={css.action} onClick={onCopy}>{t('selection.copy')}</button>
    </div>
  )
}
