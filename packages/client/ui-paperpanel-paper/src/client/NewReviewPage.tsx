/**
 * 新审稿 (editors.html 0): one page, left-aligned like 新对话 — the lede, a box to bring in a new paper (Word · PDF ·
 * LaTeX project; the service's picker), and the papers already here with their version and last review, each with
 * 「审这篇」. Choosing one opens the same 「开始审稿」 settings; starting opens the paper on its progress.
 */
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { readPaper, readReview, type PaperSummary } from './papers-bridge.ts'
import { StartReviewDialog } from './StartReviewDialog.tsx'
import css from './NewReviewPage.module.css'

/** A paper listed here: its workspace row and what the service says about it. */
export interface ListedPaper {
  readonly workspaceId: string
  readonly path: string
  readonly title: string
}

/** Props of the page. */
export interface NewReviewPageProps extends PropsLocale<'paperpanelPaper'> {
  /** The papers in the sidebar's 论文 group (selector hook from the plugin's papers source). */
  readonly usePapers: <T>(selector: (papers: readonly ListedPaper[]) => T) => T
  /** Bring in a new paper (the service's picker); it then opens as its own page. */
  readonly importPaper: () => void
  /** Bring in a file or LaTeX folder dropped on the page; it then opens like a picked one. */
  readonly importDropped: (file: File) => Promise<'imported' | 'unsupported'>
  /** Open a paper's page (on its progress once a run has started). */
  readonly openPaper: (paper: ListedPaper) => void
}

/** What the page can take from a drop: Word, PDF, a .tex or .zip LaTeX project, or a folder (Max cad1a385). */
const DROPPABLE = /\.(docx|pdf|tex|zip)$/i

/** Whether a drag carries files from the system (not text or a link from a web page). */
const carriesFiles = (event: { readonly dataTransfer: DataTransfer | null }): boolean =>
  event.dataTransfer?.types.includes('Files') === true

/** The drop's message under the import box: red when nothing could be taken, grey when only the first was. */
type DropNote = { readonly kind: 'error' | 'note'; readonly text: string; readonly seq: number }

interface PaperFacts {
  readonly summary: PaperSummary
  readonly version: number
  /** The latest round on this version: its number and how many comments it left (Max 2c46a449). */
  readonly last: { readonly round: number; readonly comments: number } | undefined
}

/**
 * @param props - the papers, import and open actions, and the locale seat.
 * @returns the page.
 */
export function NewReviewPage({ usePapers, importPaper, importDropped, openPaper, t }: NewReviewPageProps): ReactNode {
  const papers = usePapers(list => list)
  const [facts, setFacts] = useState<ReadonlyMap<string, PaperFacts>>(new Map())
  const [choosing, setChoosing] = useState<ListedPaper>()
  // Papers the service could not read: listed with 「打不开」 and no 「审这篇」 (Max 2cda737e).
  const [unreadable, setUnreadable] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const lifetime = new AbortController()
    const live = (): boolean => !lifetime.signal.aborted
    for (const paper of papers) {
      void (async () => {
        const summary = await readPaper(paper.path)
        const review = await readReview(summary.folder, summary.currentRevisionId).catch(() => null)
        const version = Math.max(1, summary.revisions.findIndex(revision => revision.id === summary.currentRevisionId) + 1)
        if (live()) setFacts(map => new Map(map).set(paper.path, {
          summary, version, last: review == null ? undefined : { round: review.round, comments: review.counts.total },
        }))
      })().catch(() => { if (live()) setUnreadable(set => new Set(set).add(paper.path)) })
    }
    return () => { lifetime.abort() }
  }, [papers])
  const chosen = choosing === undefined ? undefined : facts.get(choosing.path)
  // Owner point 6 / Max cad1a385: the whole page takes a dropped paper; while files are dragged over the window the
  // import box says 「松开导入」. Only this page takes drops.
  const [dragging, setDragging] = useState(false)
  const [note, setNote] = useState<DropNote>()
  const noteSeq = useRef(0)
  useEffect(() => {
    const onEnter = (event: globalThis.DragEvent): void => { if (carriesFiles(event)) setDragging(true) }
    // Leaving the window (no element to go to) or ending anywhere puts the box back.
    const onLeave = (event: globalThis.DragEvent): void => { if (event.relatedTarget === null) setDragging(false) }
    const onEnd = (): void => { setDragging(false) }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onEnd)
    window.addEventListener('dragend', onEnd)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onEnd)
      window.removeEventListener('dragend', onEnd)
    }
  }, [])
  // The red line fades after 3 s (the grey one stays until the next drop).
  useEffect(() => {
    if (note?.kind !== 'error') return
    const timer = window.setTimeout(() => { setNote(current => current?.seq === note.seq ? undefined : current) }, 3000)
    return () => { window.clearTimeout(timer) }
  }, [note])
  const say = (kind: DropNote['kind'], text: string): void => {
    noteSeq.current += 1
    setNote({ kind, text, seq: noteSeq.current })
  }
  const onDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (!carriesFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    setDragging(false)
    const files = [...event.dataTransfer.files]
    const first = files[0]
    // A folder has no extension; the app checks what is inside (a LaTeX project or not).
    const folder = event.dataTransfer.items[0]?.webkitGetAsEntry?.()?.isDirectory === true
    if (first === undefined || (!folder && !DROPPABLE.test(first.name))) {
      say('error', t('newReview.dropUnsupported'))
      return
    }
    setNote(undefined)
    void importDropped(first).then((outcome) => {
      if (outcome === 'unsupported') say('error', t('newReview.dropUnsupported'))
      else if (files.length > 1) say('note', t('newReview.dropOne', { name: first.name }))
    }, (error: unknown) => {
      // No file path (dragged from a web page) or the import failed: nothing was taken.
      console.warn('[paper] drop import failed', error)
      say('error', t('newReview.dropUnsupported'))
    })
  }
  return (
    <div className={css.page} onDragOver={onDragOver} onDrop={onDrop}>
      <div className={css.column}>
        <h1 className={css.title}>{t('newReview.title')}</h1>
        <p className={css.lede}>{t('newReview.lede')}</p>
        <div className={css.drop}>
          <div className={css.zone} data-dragging={dragging || undefined}>
            <span className={css.icon} aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75"
                strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                <path d="M14 3v5h5" /><path d="M12 12v6" /><path d="m9 15 3-3 3 3" /></svg>
            </span>
            <span className={css.zoneText}>
              <b>{dragging ? t('newReview.release') : t('newReview.drop')}</b>
              <small>{t('newReview.formats')}</small>
            </span>
            <button type="button" className={css.primary} onClick={importPaper}>{t('newReview.choose')}</button>
          </div>
        </div>
        {note !== undefined && (
          <p key={note.seq} className={note.kind === 'error' ? css.dropError : css.dropNote} role={note.kind === 'error' ? 'alert' : 'status'}>
            {note.text}
          </p>
        )}
        {papers.length > 0 && <>
          <p className={css.listHead}>{t('newReview.existing')}</p>
          <ul className={css.list}>
            {papers.map((paper) => {
              const known = facts.get(paper.path)
              return (
                <li key={paper.path} className={css.row}>
                  <span className={css.name}>{known?.summary.name ?? paper.title}</span>
                  {known === undefined && unreadable.has(paper.path) && <small className={css.facts}>{t('newReview.unreadable')}</small>}
                  {known !== undefined && (
                    <small className={css.facts}>
                      {known.last === undefined
                        ? t('newReview.notReviewed', { n: known.version })
                        : t('newReview.lastReview', { n: known.version, rounds: known.last.round, comments: known.last.comments })}
                    </small>
                  )}
                  <button type="button" className={css.outline} disabled={known === undefined} onClick={() => { setChoosing(paper) }}>
                    {t('newReview.review')}
                  </button>
                </li>
              )
            })}
          </ul>
        </>}
      </div>
      {choosing !== undefined && chosen !== undefined && (
        <StartReviewDialog paper={chosen.summary} version={chosen.version} t={t} onClose={() => { setChoosing(undefined) }}
          onStarted={() => { setChoosing(undefined); openPaper(choosing) }} />
      )}
    </div>
  )
}
