/**
 * The reading view's pages: PDF.js canvases stacked on the sidebar-tone canvas, each white page with its highlight
 * layer and a selectable text layer above it. Pages render lazily as they near the viewport and follow the zoom:
 * the page box changes size at once (highlights, outlines and text are laid out in fractions of the page, so they
 * stay on their words), and the canvas is drawn again a moment after the zoom settles.
 *
 * Highlights are page regions in PDF points (origin bottom-left), converted with each page's own viewport so rotation
 * and MediaBox offsets are honoured. A click on a highlight selects its comment; a drag selects text (Max 40f14a23),
 * so the highlights do not take the pointer and a click is matched to them by position.
 */
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { TextLayer, type PageViewport, type PDFPageProxy } from 'pdfjs-dist'
import type { PdfDocument } from './pdf/document.ts'
import type { SourceBox } from './source-bridge.ts'
import { readTextSelection, type TextSelection } from './selection.ts'
import css from './PdfPages.module.css'

/** One highlight on one page: its line quads and whether it is the selected one. */
export interface PageHighlight {
  readonly id: string
  readonly page: number
  readonly quads: readonly (readonly number[])[]
  readonly selected: boolean
  /** The mark's accessible name (it is a button with no text): the comment's title, the imported passage, or what it is. */
  readonly name: string
  /** P0 / P1 / P2 colour the mark (owner point 7); anything else uses the plain mark colour. */
  readonly level?: string | undefined
  /** Already revised as the comment suggested: a green dashed underline instead of the fill, this text on hover. */
  readonly applied?: string | undefined
}

/** An unsaved change on a draft preview page (#43), in PDF points from the page's top left. */
export interface DraftMark {
  readonly page: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Rectangles of one highlight, in CSS pixels of the page at scale 1. */
interface Box { readonly left: number; readonly top: number; readonly width: number; readonly height: number }

function boxesOf(quads: readonly (readonly number[])[], viewport: PageViewport): Box[] {
  return quads.flatMap((quad) => {
    if (quad.length < 8) return []
    const points = [0, 2, 4, 6].map(index => viewport.convertToViewportPoint(quad[index] ?? 0, quad[index + 1] ?? 0) as [number, number])
    const xs: number[] = points.map(point => point[0])
    const ys: number[] = points.map(point => point[1])
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    return [{ left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }]
  })
}

/** Props of the page column. */
export interface PdfPagesProps {
  readonly document: PdfDocument
  /** CSS pixels per PDF point (100% is 96 / 72). */
  readonly scale: number
  readonly highlights: readonly PageHighlight[]
  readonly onSelectHighlight: (id: string) => void
  /** Accessible name of one page image. */
  readonly pageLabel: (page: number) => string
  /** Scroll this highlight into view when it changes. */
  readonly revealId?: string | undefined
  /** LaTeX with the source pane open: a double click on a page, in PDF points from its top-left (SyncTeX). */
  readonly onPageDoubleClick?: ((page: number, x: number, y: number) => void) | undefined
  /** LaTeX: the boxes of the source line clicked in the source pane, outlined and scrolled into view. */
  readonly outlines?: readonly SourceBox[] | undefined
  /** The outline is letting go: it fades out (150 ms) before it is removed (owner point 7). */
  readonly outlinesFading?: boolean | undefined
  /** LaTeX draft preview (#43): where the unsaved changes landed, in PDF points from each page's top left. */
  readonly draftMarks?: readonly DraftMark[] | undefined
  /** A click on the pages that hit no highlight (and selected no text): the selected comment is let go. */
  readonly onClearSelection?: (() => void) | undefined
  /** The grey line under each page (「第 2 / 20 页」, the old app). */
  readonly pageCaption?: ((page: number, total: number) => string) | undefined
  /** Text selected on the pages (on release), or null when the selection is gone. */
  readonly onTextSelect?: ((selection: TextSelection | null) => void) | undefined
}

/**
 * Render every page of a loaded document.
 * @param props - document, zoom, highlights and callbacks.
 * @returns the page column.
 */
export function PdfPages(props: PdfPagesProps): ReactNode {
  const { document, scale, highlights, onSelectHighlight, pageLabel, revealId, onPageDoubleClick, outlines, outlinesFading } = props
  const { draftMarks } = props
  const { onTextSelect, onClearSelection, pageCaption } = props
  const pages = Array.from({ length: document.numPages }, (_, index) => index + 1)
  const column = useRef<HTMLDivElement>(null)
  const pressed = useRef<{ readonly x: number; readonly y: number } | undefined>(undefined)
  useEffect(() => {
    if (revealId === undefined) return
    const target = column.current?.querySelector<HTMLElement>(`[data-highlight-id="${CSS.escape(revealId)}"]`)
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // Also when the highlights arrive after the selection (comments and places load after the pages).
  }, [revealId, highlights.length])
  useEffect(() => {
    if (outlines === undefined || outlines.length === 0) return
    column.current?.querySelector<HTMLElement>('[data-source-outline]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [outlines])
  // The selection can also go away without a release here (a click elsewhere, Esc, typing): report that.
  useEffect(() => {
    if (onTextSelect === undefined) return
    const onChange = (): void => {
      const selection = window.getSelection()
      if (selection === null || selection.isCollapsed) onTextSelect(null)
    }
    window.document.addEventListener('selectionchange', onChange)
    return () => { window.document.removeEventListener('selectionchange', onChange) }
  }, [onTextSelect])
  const release = (event: React.PointerEvent<HTMLDivElement>): void => {
    const start = pressed.current
    pressed.current = undefined
    if (start === undefined || event.button !== 0) return
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 4
    const node = column.current
    if (node === null) return
    const selection = readTextSelection(node)
    if (selection !== null) { onTextSelect?.(selection); return }
    if (moved) return
    // A click: the highlight under it, last drawn first (the highlights let the pointer through to the text).
    const pageNode = (event.target as HTMLElement).closest<HTMLElement>('[data-paper-page]')
    const hit = pageNode?.querySelectorAll<HTMLElement>('[data-mark-id]')
    for (const mark of [...(hit ?? [])].reverse()) {
      const box = mark.getBoundingClientRect()
      if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom) {
        onSelectHighlight(mark.dataset.markId ?? '')
        return
      }
    }
    onClearSelection?.()
  }
  return (
    <div ref={column} className={css.column} data-outlines-fading={outlinesFading === true || undefined}
      onPointerDown={(event) => { pressed.current = { x: event.clientX, y: event.clientY } }} onPointerUp={release}>
      {pages.map(page => (
        <Fragment key={page}>
          <PdfPage document={document} page={page} scale={scale} label={pageLabel(page)}
            highlights={highlights.filter(highlight => highlight.page === page)} onSelectHighlight={onSelectHighlight}
            onDoubleClick={onPageDoubleClick} outlines={outlines?.filter(box => box.page === page)}
            draftMarks={draftMarks?.filter(mark => mark.page === page)} />
          {pageCaption !== undefined && <p className={css.caption}>{pageCaption(page, pages.length)}</p>}
        </Fragment>
      ))}
    </div>
  )
}

/** The page at scale 1 (CSS pixels = PDF points), for sizes and for the layers laid out in fractions of it. */
interface BasePage { readonly proxy: PDFPageProxy; readonly viewport: PageViewport }

function PdfPage({ document, page, scale, label, highlights, onSelectHighlight, onDoubleClick, outlines, draftMarks }: {
  readonly document: PdfDocument
  readonly page: number
  readonly scale: number
  readonly label: string
  readonly highlights: readonly PageHighlight[]
  readonly onSelectHighlight: (id: string) => void
  readonly onDoubleClick?: ((page: number, x: number, y: number) => void) | undefined
  readonly outlines?: readonly SourceBox[] | undefined
  readonly draftMarks?: readonly DraftMark[] | undefined
}): ReactNode {
  const host = useRef<HTMLDivElement>(null)
  const drawing = useRef<HTMLDivElement>(null)
  const textHost = useRef<HTMLDivElement>(null)
  const text = useRef<TextLayer | undefined>(undefined)
  const scaleNow = useRef(scale)
  scaleNow.current = scale
  const [near, setNear] = useState(page <= 2)
  const [base, setBase] = useState<BasePage>()
  useEffect(() => {
    const node = host.current
    if (node === null || typeof IntersectionObserver === 'undefined') { setNear(true); return }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(entry => entry.isIntersecting)) setNear(true)
    }, { rootMargin: '150% 0px' })
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [])
  // Page size first (cheap), so the column keeps its height before pages render.
  useEffect(() => {
    let live = true
    void document.getPage(page).then((proxy) => {
      if (live) setBase({ proxy, viewport: proxy.getViewport({ scale: 1 }) })
    })
    return () => { live = false }
  }, [document, page])
  // The canvas: drawn on a fresh canvas that replaces the old one when done, so a zoom never shows a blank page;
  // a zoom waits 120 ms for the next step before drawing.
  useEffect(() => {
    const holder = drawing.current
    if (!near || base === undefined || holder === null) return
    let task: { cancel(): void; promise: Promise<unknown> } | undefined
    let live = true
    const draw = (): void => {
      const viewport = base.proxy.getViewport({ scale })
      const ratio = Math.min(window.devicePixelRatio, Math.sqrt(16_777_216 / (viewport.width * viewport.height)))
      const canvas = window.document.createElement('canvas')
      canvas.className = css.canvas ?? ''
      canvas.width = Math.max(1, Math.floor(viewport.width * ratio))
      canvas.height = Math.max(1, Math.floor(viewport.height * ratio))
      const render = base.proxy.render({ canvas, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] })
      task = render
      render.promise.then(() => { if (live) holder.replaceChildren(canvas) }, (error: unknown) => {
        if (live && !(error instanceof Error && error.name === 'RenderingCancelledException')) console.warn('[paper] page render failed', error)
      })
    }
    const timer = window.setTimeout(draw, holder.childElementCount === 0 ? 0 : 120)
    return () => { live = false; window.clearTimeout(timer); task?.cancel() }
  }, [base, near, scale])
  // The text layer: laid out once; its spans sit in fractions of the page and its type follows --total-scale-factor,
  // so a zoom only needs it measured again once the zoom settles.
  useEffect(() => {
    const container = textHost.current
    if (!near || base === undefined || container === null) return
    let live = true
    void base.proxy.getTextContent().then((content) => {
      if (!live) return
      const layer = new TextLayer({ textContentSource: content, container, viewport: base.proxy.getViewport({ scale: scaleNow.current }) })
      text.current = layer
      return layer.render()
    }).catch((error: unknown) => {
      if (live && !(error instanceof Error && error.name === 'AbortException')) console.warn('[paper] text layer failed', error)
    })
    return () => {
      live = false
      text.current?.cancel()
      text.current = undefined
      container.replaceChildren()
    }
  }, [base, near])
  useEffect(() => {
    if (base === undefined) return
    const timer = window.setTimeout(() => { text.current?.update({ viewport: base.proxy.getViewport({ scale }) }) }, 120)
    return () => { window.clearTimeout(timer) }
  }, [base, scale])
  const width = base?.viewport.width
  const height = base?.viewport.height
  const style = width === undefined || height === undefined ? undefined : {
    width: `${width * scale}px`,
    height: `${height * scale}px`,
    // PDF.js's text layer reads these (its spans' type size and the layer's own size).
    '--scale-factor': scale,
    '--total-scale-factor': scale,
    '--user-unit': 1,
    '--scale-round-x': '1px',
    '--scale-round-y': '1px',
  } as CSSProperties
  return (
    <div ref={host} className={css.page} data-paper-page={page} style={style}
      onDoubleClick={onDoubleClick === undefined || base === undefined ? undefined : (event) => {
        // Points from the page's top-left, as SyncTeX reads them; the word the double click selected is let go.
        const rect = event.currentTarget.getBoundingClientRect()
        window.getSelection()?.removeAllRanges()
        onDoubleClick(page, (event.clientX - rect.left) / rect.width * base.viewport.width,
          (event.clientY - rect.top) / rect.height * base.viewport.height)
      }}>
      <div ref={drawing} className={css.drawing} role="img" aria-label={label} />
      {base !== undefined && (
        <div className={css.marks}>
          {highlights.map(highlight => boxesOf(highlight.quads, base.viewport).map((box, index) => (
            <Tooltip key={`${highlight.id}-${index}`} label={highlight.applied ?? ''} side="top" portal
              disabled={highlight.applied === undefined}>
              <button
                type="button"
                tabIndex={index === 0 ? 0 : -1}
                data-highlight-id={index === 0 ? highlight.id : undefined}
                data-mark-id={highlight.id}
                data-level={highlight.level}
                data-applied={highlight.applied === undefined ? undefined : ''}
                aria-label={highlight.name}
                className={clsx(css.mark, highlight.selected && css.markSelected)}
                style={{
                  left: `${(box.left / base.viewport.width) * 100}%`,
                  top: `${(box.top / base.viewport.height) * 100}%`,
                  width: `${(box.width / base.viewport.width) * 100}%`,
                  height: `${(box.height / base.viewport.height) * 100}%`,
                }}
                onClick={() => { onSelectHighlight(highlight.id) }}
              />
            </Tooltip>
          )))}
          {(draftMarks ?? []).map((mark, index) => (
            <span key={`draft-${index}`} className={css.draftMark} data-draft-mark="" aria-hidden="true"
              style={{
                left: `${(mark.x / base.viewport.width) * 100}%`,
                top: `${(mark.y / base.viewport.height) * 100}%`,
                width: `${(mark.width / base.viewport.width) * 100}%`,
                height: `${(mark.height / base.viewport.height) * 100}%`,
              }} />
          ))}
          {(outlines ?? []).map((box, index) => (
            <span key={`outline-${index}`} className={css.outline} data-source-outline={index === 0 ? '' : undefined} aria-hidden="true"
              style={{
                left: `${(box.h / base.viewport.width) * 100}%`,
                top: `${((box.v - box.H) / base.viewport.height) * 100}%`,
                width: `${(box.W / base.viewport.width) * 100}%`,
                height: `${(box.H / base.viewport.height) * 100}%`,
              }} />
          ))}
        </div>
      )}
      <div ref={textHost} className={clsx('textLayer', css.text)} />
    </div>
  )
}
