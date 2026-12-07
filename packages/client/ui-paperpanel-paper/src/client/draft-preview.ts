/**
 * The LaTeX draft preview for the reading view (#43, Theo ad6ef2630a): while a LaTeX paper has unsaved changes the
 * Host compiles the draft a moment after the last change and keeps the last good build. The reading view opens one
 * view per visit (a fresh viewId), reads the state now and then while it builds, reads a build's PDF by its id, and
 * closes the view when it leaves. Word papers have no draft preview (方案 B).
 */
import { useEffect, useRef, useState } from 'react'
import { papersApi, type Reply } from './papers-bridge.ts'
import type { PaperDraftDiagnostic, PaperDraftIdentity } from './paper-draft-bridge.ts'

/** A rectangle on a page, in PDF points from the page's top left; pages count from 1. */
export interface DraftPreviewBox {
  readonly page: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** One compiled draft, with the changes SyncTeX could place on its pages. */
export interface DraftPreviewBuild extends PaperDraftIdentity {
  readonly buildId: string
  readonly markers: readonly { readonly changeId: string; readonly boxes: readonly DraftPreviewBox[] }[]
}

/** Why no preview came out (render_busy is not a failure: another compile is running; the next read tries again). */
export type DraftPreviewFailure =
  | 'compile_failed' | 'render_busy' | 'too_large' | 'timeout' | 'sandbox_unavailable' | 'tools_missing' | 'unsupported_engine'

/** Where the preview stands; the saved version is always the fallback. */
export type DraftPreviewState = PaperDraftIdentity & {
  readonly savedRevisionId: string
  readonly savedVersion: number
  readonly count: number
} & (
  | { readonly status: 'idle' }
  | { readonly status: 'building'; readonly previous?: DraftPreviewBuild }
  | { readonly status: 'ready'; readonly preview: DraftPreviewBuild }
  | { readonly status: 'failed'; readonly reason: DraftPreviewFailure; readonly diagnostics: readonly PaperDraftDiagnostic[] }
)

interface PreviewApi {
  openPaperDraftPreview(folder: string, view: { readonly viewId: string }): Promise<Reply<DraftPreviewState | null>>
  getPaperDraftPreview(folder: string, view: { readonly viewId: string }): Promise<Reply<DraftPreviewState | null>>
  readPaperDraftPreviewPdf(folder: string, view: { readonly viewId: string; readonly buildId: string }):
  Promise<Reply<{ readonly pdfBase64: string } | null>>
  closePaperDraftPreview(folder: string, view: { readonly viewId: string }): Promise<Reply<null>>
}

const api = (): PreviewApi => papersApi() as PreviewApi

async function unwrap<T>(reply: Promise<Reply<T>>): Promise<T> {
  const result = await reply
  if (!result.ok) throw new Error(result.error)
  return result.value
}

/**
 * A build's PDF.
 * @returns the bytes, or null when the build is gone (a newer one replaced it).
 */
export async function readDraftPreviewPdf(folder: string, viewId: string, buildId: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const value = await unwrap(api().readPaperDraftPreviewPdf(folder, { viewId, buildId }))
  if (value === null) return null
  const binary = atob(value.pdfBase64)
  const pdf = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) pdf[index] = binary.charCodeAt(index)
  return pdf
}

/** How often the state is read while a build runs, and otherwise while unsaved changes may start one. */
const BUILDING_POLL_MS = 1000
const WATCH_POLL_MS = 2500

let viewSerial = 0
const newViewId = (): string => {
  viewSerial += 1
  return `view-${Date.now().toString(36)}-${viewSerial}-${Math.random().toString(36).slice(2, 8)}`
}

/** The build a reading view shows: the ready one, or while a newer one builds, the one before it. */
export function shownBuild(state: DraftPreviewState | undefined): DraftPreviewBuild | undefined {
  if (state?.status === 'ready') return state.preview
  if (state?.status === 'building') return state.previous
  return undefined
}

/**
 * Follow the draft preview for one visit of the reading view.
 * @param folder - the paper; undefined (a Word paper, an older version on screen) follows nothing.
 * @param draftSeq - the draft's sequence: a change made here reads the state at once.
 * @returns the view id (for reading a build's PDF) and the latest state; undefined before the first answer, or when
 *   the Host has no preview for this paper.
 */
export function useDraftPreview(folder: string | undefined, draftSeq: number | undefined): {
  readonly viewId: string | undefined
  readonly state: DraftPreviewState | undefined
} {
  const [view, setView] = useState<{ readonly folder: string; readonly viewId: string }>()
  const [state, setState] = useState<DraftPreviewState>()
  const [tick, setTick] = useState(0)
  const live = useRef(true)
  // Open one view per visit; close it when the view leaves (or the paper changes).
  useEffect(() => {
    if (folder === undefined) { setView(undefined); setState(undefined); return }
    live.current = true
    const viewId = newViewId()
    setView({ folder, viewId })
    void unwrap(api().openPaperDraftPreview(folder, { viewId })).then((value) => {
      if (live.current) setState(value ?? undefined)
    }, (error: unknown) => { console.warn('[paper] the draft preview did not open', folder, error) })
    return () => {
      live.current = false
      setState(undefined)
      void unwrap(api().closePaperDraftPreview(folder, { viewId })).catch(() => undefined)
    }
  }, [folder])
  // Read again: at once after a change here, then often while building, and now and then otherwise.
  useEffect(() => {
    if (view === undefined) return
    let cancelled = false
    const building = state?.status === 'building' || (state?.status === 'failed' && state.reason === 'render_busy')
    const timer = window.setTimeout(() => {
      void unwrap(api().getPaperDraftPreview(view.folder, { viewId: view.viewId })).then((value) => {
        if (!cancelled && live.current) setState(value ?? undefined)
      }, () => undefined).finally(() => { if (!cancelled) setTick(value => value + 1) })
    }, tick === 0 ? 0 : building ? BUILDING_POLL_MS : WATCH_POLL_MS)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [view, draftSeq, tick, state?.status])
  return { viewId: view?.viewId, state: view === undefined ? undefined : state }
}
