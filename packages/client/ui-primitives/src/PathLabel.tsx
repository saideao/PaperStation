/** A single-line file path whose trailing characters remain visible in narrow toolbars. */
import { useLayoutEffect, useRef, useState, type HTMLAttributes } from 'react'
import clsx from 'clsx'
import { pathPartsOf } from '@deepseek-ai/dsh-util-workspace-path'
import { Tooltip } from './Tooltip.tsx'
import css from './PathLabel.module.css'

/**
 * Render subdued directories and a primary filename, with the complete path in a tooltip when clipped.
 * Fitting text is left-aligned. Clipped paths preserve the filename where space allows.
 * The fade updates on path changes and, when ResizeObserver is available, size changes.
 * @param props - File path and attributes for its outer span; callers own toolbar spacing.
 * @returns the path label.
 */
export function PathLabel({ path, className, ellipsis = 'start', ...attributes }: {
  path: string
  ellipsis?: 'start' | 'middle'
} & Omit<HTMLAttributes<HTMLSpanElement>, 'children' | 'title'>) {
  const boxRef = useRef<HTMLSpanElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const { directory, name } = pathPartsOf(path)
  // The overflow sits at the start edge (flex-end keeps the filename visible), which scrollWidth never reports, so the
  // tooltip follows this measured clip state rather than Tooltip's own onlyWhenClipped probe.
  const [clipped, setClipped] = useState(false)
  useLayoutEffect(() => {
    // Both spans mount unconditionally before this layout effect runs.
    const outer = boxRef.current as HTMLSpanElement
    const inner = textRef.current as HTMLSpanElement
    const apply = (): void => {
      const next = ellipsis === 'middle'
        ? [...inner.children].some(segment => segment.scrollWidth > segment.clientWidth)
        : inner.offsetWidth > outer.clientWidth
      outer.toggleAttribute('data-path-clipped', next)
      setClipped(next)
    }
    apply()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(apply)
    observer?.observe(outer)
    observer?.observe(inner)
    return () => { observer?.disconnect() }
  }, [path, ellipsis])
  return (
    <Tooltip label={path} side="bottom" portal disabled={!clipped}>
      <span {...attributes} ref={boxRef} className={clsx(css.path, className)} data-path-label data-path-ellipsis={ellipsis}>
        <span ref={textRef} className={css.text}>
          {directory !== '' && <span className={css.directory}>{directory}</span>}
          <span className={css.name}>{name}</span>
        </span>
      </span>
    </Tooltip>
  )
}
