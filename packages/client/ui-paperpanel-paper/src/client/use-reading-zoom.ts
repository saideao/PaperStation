/**
 * The reading view's zoom (Max 40f14a23): each paper's last zoom (fit width up to 125% at first), the fit modes
 * following the pane's size, ⌘+ / ⌘− / ⌘0 and the trackpad pinch, and a zoom that keeps the point under the pointer
 * (or the pane's middle) where it was instead of jumping back to the first page.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { PdfDocument } from './pdf/document.ts'
import { PAGE_SCALE, pinchZoom, readZoom, stepZoom, writeZoom, zoomPercent, type Size, type ZoomMode } from './zoom.ts'

/** The pages' padding inside the scroller (PdfPages.module.css .column), left out of the fit; 2px more across, so a
 * fitted page never rounds into a horizontal scrollbar. */
const PAD_X = 66
const PAD_Y = 40

/** Where a zoom is anchored: a page and the fraction of it under a screen point. */
interface Anchor { readonly page: HTMLElement; readonly fx: number; readonly fy: number; readonly x: number; readonly y: number }

/** The zoom state and its actions. */
export interface ReadingZoom {
  readonly mode: ZoomMode
  /** The percent the mode comes to now. */
  readonly percent: number
  /** CSS pixels per PDF point. */
  readonly scale: number
  /** Set a mode or percent, anchored at a screen point (the pane's middle when absent). */
  readonly zoomTo: (mode: ZoomMode, at?: { readonly x: number; readonly y: number }) => void
  readonly zoomIn: () => void
  readonly zoomOut: () => void
}

/**
 * @param scroller - the pages' scroller.
 * @param document - the loaded document (its first page sets the fit), absent while it loads.
 * @param folder - paper folder (the zoom is kept per paper).
 * @param active - whether the keys and the pinch apply (the reading view is shown).
 * @returns the zoom.
 */
export function useReadingZoom(scroller: RefObject<HTMLDivElement | null>, document: PdfDocument | undefined, folder: string,
  active: boolean): ReadingZoom {
  const [mode, setMode] = useState<ZoomMode>(() => readZoom(folder))
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 })
  const [page, setPage] = useState<Size>({ width: 0, height: 0 })
  const anchor = useRef<Anchor | undefined>(undefined)
  useEffect(() => { setMode(readZoom(folder)) }, [folder])
  useEffect(() => {
    const node = scroller.current
    if (node === null || typeof ResizeObserver === 'undefined') return
    const measure = (): void => {
      setRoom({ width: Math.max(0, node.clientWidth - PAD_X), height: Math.max(0, node.clientHeight - PAD_Y) })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [scroller])
  useEffect(() => {
    if (document === undefined) return
    let live = true
    void document.getPage(1).then((proxy) => {
      const viewport = proxy.getViewport({ scale: 1 })
      if (live) setPage({ width: viewport.width, height: viewport.height })
    })
    return () => { live = false }
  }, [document])
  const percent = zoomPercent(mode, room, page)
  const percentNow = useRef(percent)
  percentNow.current = percent
  const zoomTo = useCallback((next: ZoomMode, at?: { readonly x: number; readonly y: number }) => {
    const node = scroller.current
    if (node !== null) {
      const box = node.getBoundingClientRect()
      const x = at?.x ?? box.left + box.width / 2
      const y = at?.y ?? box.top + box.height / 2
      const pages = [...node.querySelectorAll<HTMLElement>('[data-paper-page]')]
      const under = pages.find(item => item.getBoundingClientRect().bottom >= y) ?? pages.at(-1)
      if (under !== undefined) {
        const rect = under.getBoundingClientRect()
        anchor.current = { page: under, fx: (x - rect.left) / Math.max(1, rect.width), fy: (y - rect.top) / Math.max(1, rect.height), x, y }
      }
    }
    setMode(next)
    writeZoom(folder, next)
  }, [folder, scroller])
  // After the pages took their new size: scroll so the anchored point is back under the pointer.
  useLayoutEffect(() => {
    const node = scroller.current
    const held = anchor.current
    anchor.current = undefined
    if (node === null || held === undefined || !held.page.isConnected) return
    const rect = held.page.getBoundingClientRect()
    node.scrollTop += rect.top + held.fy * rect.height - held.y
    node.scrollLeft += rect.left + held.fx * rect.width - held.x
  }, [percent, scroller])
  const zoomIn = useCallback(() => { zoomTo(stepZoom(percentNow.current, 1)) }, [zoomTo])
  const zoomOut = useCallback(() => { zoomTo(stepZoom(percentNow.current, -1)) }, [zoomTo])
  // ⌘+ / ⌘− / ⌘0 (back to fit width) while the reading view shows.
  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent): void => {
      // Capture phase: the app's own guard against browser zoom marks ⌘= / ⌘− handled before they bubble here.
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      if (event.key === '=' || event.key === '+') zoomIn()
      else if (event.key === '-' || event.key === '_') zoomOut()
      else if (event.key === '0') zoomTo('auto')
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('keydown', onKey, true) }
  }, [active, zoomIn, zoomOut, zoomTo])
  // The trackpad pinch arrives as a wheel with ctrlKey; it zooms around the pointer and never scrolls.
  useEffect(() => {
    const node = scroller.current
    if (!active || node === null) return
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return
      event.preventDefault()
      zoomTo(Math.round(pinchZoom(percentNow.current, event.deltaY) * 10) / 10, { x: event.clientX, y: event.clientY })
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => { node.removeEventListener('wheel', onWheel) }
  }, [active, scroller, zoomTo])
  return { mode, percent, scale: percent / 100 * PAGE_SCALE, zoomTo, zoomIn, zoomOut }
}
