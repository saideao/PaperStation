import { useLayoutEffect, useRef, type ReactNode } from 'react'
import clsx from 'clsx'
import css from './ComposerControlRow.module.css'

/**
 * Keep composer controls on one line. The Project and branch group gives way
 * before the model. The fixed group keeps modes and other actions whole.
 * @param props - the three control groups and optional surface spacing.
 * @returns the composer control row.
 */
export function ComposerControlRow({ leading, model, fixed, className }: {
  leading?: ReactNode
  model?: ReactNode
  fixed?: ReactNode
  className?: string | undefined
}) {
  const row = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = row.current
    if (element === null) return
    const measure = (): void => {
      // Recheck the expanded layout so widening can restore its labels.
      element.removeAttribute('data-composer-tight')
      element.removeAttribute('data-composer-compact')
      if (element.querySelector('[data-composer-icon-fallback]') !== null
        && element.scrollWidth > element.clientWidth + 1) {
        element.setAttribute('data-composer-compact', '')
        // Very small panes need the label limits and the control chrome's tighter spacing.
        element.toggleAttribute('data-composer-tight', element.scrollWidth > element.clientWidth + 1)
      }
    }
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    resize?.observe(element)
    for (const group of element.children) resize?.observe(group)
    const content = new MutationObserver(measure)
    content.observe(element, { childList: true, characterData: true, subtree: true })
    measure()
    return () => {
      resize?.disconnect()
      content.disconnect()
    }
  }, [])
  return (
    <div ref={row} className={clsx(css.row, className)} data-composer-control-row>
      <div className={css.leading} data-composer-control-leading>{leading}</div>
      <div className={css.model} data-composer-control-model>{model}</div>
      <div className={css.fixed} data-composer-control-fixed>{fixed}</div>
    </div>
  )
}

/**
 * Label within a shrinkable composer control. Give the enclosing trigger a
 * shared Tooltip with onlyWhenClipped to expose the full name.
 * @param props - the text or rich model label and optional surface text style.
 * @returns the single-line label.
 */
export function ComposerControlLabel({ children, className }: {
  children: ReactNode
  className?: string | undefined
}) {
  // The outer box carries the minimum width; only the inner text is clamped, so a name that fits shows no ellipsis.
  return (
    <span className={clsx(css.label, className)} data-composer-control-label>
      <span className={css.text}>{children}</span>
    </span>
  )
}
