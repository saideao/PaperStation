/**
 * A column divider that can be dragged (owner points 3 and 5, Max restore-v1): 1px line, 6px grab area, primary colour while
 * hovered or dragged, col-resize cursor; the width is kept per paper. Keyboard: ← / → by 16px.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import css from './Divider.module.css'

/** A width the user can drag, kept in localStorage under `key`, within [min, max] (max may follow the frame). */
export function useDragWidth(key: string, initial: number, min: number, max: () => number): readonly [number, (value: number) => void] {
  const [width, setWidth] = useState(() => {
    try {
      const stored = Number(localStorage.getItem(key))
      return Number.isFinite(stored) && stored > 0 ? stored : initial
    } catch { return initial }
  })
  const set = useCallback((value: number) => {
    const next = Math.round(Math.min(Math.max(value, min), Math.max(min, max())))
    setWidth(next)
    try { localStorage.setItem(key, String(next)) } catch { /* not kept */ }
  }, [key, min, max])
  return [width, set] as const
}

/**
 * @param props - the width it changes and which side of the divider that column is on.
 * @returns the divider.
 */
export function Divider({ width, onWidth, side, label }: {
  readonly width: number
  readonly onWidth: (value: number) => void
  /** The resized column is to the right of the divider (it grows when dragged left) or to its left. */
  readonly side: 'left' | 'right'
  readonly label: string
}): ReactNode {
  const start = useRef<{ readonly x: number; readonly width: number } | undefined>(undefined)
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    if (!dragging) return
    const move = (event: PointerEvent): void => {
      const from = start.current
      if (from === undefined) return
      const delta = event.clientX - from.x
      onWidth(side === 'right' ? from.width - delta : from.width + delta)
    }
    const up = (): void => { start.current = undefined; setDragging(false) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  }, [dragging, onWidth, side])
  return (
    <div role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={width} tabIndex={0}
      className={dragging ? `${css.divider} ${css.active}` : css.divider}
      onPointerDown={(event) => { event.preventDefault(); start.current = { x: event.clientX, width }; setDragging(true) }}
      onKeyDown={(event) => {
        const step = event.key === 'ArrowLeft' ? -16 : event.key === 'ArrowRight' ? 16 : 0
        if (step === 0) return
        event.preventDefault()
        onWidth(side === 'right' ? width - step : width + step)
      }} />
  )
}
