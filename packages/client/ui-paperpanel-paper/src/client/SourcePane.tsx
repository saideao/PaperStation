/**
 * LaTeX source beside the pages (editors.html 2): file tabs (a grey dot on files with unsaved changes), the project's
 * file list behind a folder button, and the file in 12px monospace with line numbers and the LaTeX colouring. Clicking
 * a line outlines its sentence on the pages; a double click on the pages brings its line here (indigo tint, indigo
 * bar). Compile problems mark their line with a red dot and a red wavy underline.
 *
 * The files shown are the paper's draft (#41): what the author types goes into the same unsaved changes as accepted
 * cards, a moment after typing stops, and the draft bar under the column saves or discards them all; ⌘S saves too.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { PaperSummary } from './papers-bridge.ts'
import { latexLines } from './latex-tokens.ts'
import { readSourceProject, type CompileProblem, type SourceProject } from './source-bridge.ts'
import { isRefusal, readDraftText, stageDraftText } from './paper-draft-bridge.ts'
import { changeDraft, draftOf, identityOf, refreshDraft, usePaperDraft } from './paper-draft-store.ts'
import css from './SourcePane.module.css'

/** Height of one source line in CSS pixels (12px at line height 1.75). */
const LINE_HEIGHT = 21
/** Typing goes into the draft this long after it stops. */
const STAGE_AFTER_MS = 800

/** A line to bring into view; `seq` repeats a reveal of the same line. */
export interface SourceReveal { readonly file: string; readonly line: number; readonly seq: number }

/** Props of the source pane. */
export interface SourcePaneProps extends PropsLocale<'paperpanelPaper'> {
  readonly paper: PaperSummary
  /** Revision whose files are listed (the latest one; the draft is built on it). */
  readonly revisionId: string
  readonly reveal: SourceReveal | undefined
  /** Problems of the latest compile, marked on their lines. */
  readonly problems: readonly CompileProblem[]
  readonly onLineClick: (file: string, line: number) => void
  /** The caret moved by keyboard to this line (the pages let a source line's outline go when it leaves it). */
  readonly onCaretLine?: ((file: string, line: number) => void) | undefined
  readonly onClose: () => void
  /** Reports whether typing has not reached the draft yet. */
  readonly onDirtyChange: (dirty: boolean) => void
  /** ⌘S: the draft bar's 「存为第 N+1 版」. */
  readonly onSave?: (() => void) | undefined
  /** Filled with the pane's flush: hand any typing to the draft now; resolves false when the draft refused it. */
  readonly flushRef?: { current: (() => Promise<boolean>) | undefined } | undefined
}

/** A file as shown: `base` is the text the draft holds, `text` what is in the editor. */
interface Buffer { readonly base: string; readonly text: string }

type Opened = { readonly state: 'loading' } | { readonly state: 'ready'; readonly buffer: Buffer } | { readonly state: 'unreadable' }

/** Read one file as the draft has it, reading the draft again once when it changed meanwhile. */
async function loadDraftText(folder: string, path: string): Promise<string | undefined> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const draft = (attempt === 0 ? draftOf(folder) : undefined) ?? await refreshDraft(folder)
    if (draft === undefined) return undefined
    const text = await readDraftText(folder, identityOf(draft), path)
    if (!isRefusal(text)) return text
    if (text.reason !== 'stale_draft') return undefined
  }
  return undefined
}

/**
 * @param props - the paper, the revision, the line to reveal and the callbacks.
 * @returns the pane.
 */
export function SourcePane(props: SourcePaneProps): ReactNode {
  const { paper, revisionId, reveal, problems, onLineClick, onCaretLine, onClose, onDirtyChange, onSave, flushRef, t } = props
  const folder = paper.folder
  const draft = usePaperDraft(folder)
  const [project, setProject] = useState<SourceProject>()
  const [tabs, setTabs] = useState<readonly string[]>([])
  const [active, setActive] = useState<string>()
  const [files, setFiles] = useState<ReadonlyMap<string, Opened>>(new Map())
  const [listOpen, setListOpen] = useState(false)
  const [stageFailed, setStageFailed] = useState(false)
  const [current, setCurrent] = useState<{ readonly file: string; readonly line: number }>()
  const filesRef = useRef(files)
  filesRef.current = files
  const timers = useRef(new Map<string, number>())
  /** The draft sequence the pane's own typing produced (its own change needs no reload). */
  const ownSeq = useRef<number>()

  useEffect(() => {
    let live = true
    setFiles(new Map())
    void readSourceProject(folder, revisionId).then((value) => {
      if (!live) return
      setProject(value)
      const first = value.main ?? value.files[0]?.path
      setTabs(first === undefined ? [] : [first])
      setActive(first)
    }, (error: unknown) => { console.warn('[paper] cannot list source files', folder, error) })
    return () => { live = false }
  }, [folder, revisionId])

  const open = useCallback((path: string) => {
    setTabs(list => (list.includes(path) ? list : [...list, path]))
    setActive(path)
    setListOpen(false)
  }, [])

  // Load a file the first time it is shown.
  useEffect(() => {
    if (active === undefined || files.has(active)) return
    const path = active
    setFiles(map => new Map(map).set(path, { state: 'loading' }))
    void loadDraftText(folder, path).then((text) => {
      setFiles(map => new Map(map).set(path, text === undefined ? { state: 'unreadable' } : { state: 'ready', buffer: { base: text, text } }))
    }, () => { setFiles(map => new Map(map).set(path, { state: 'unreadable' })) })
  }, [active, files, folder])

  // A double click on the pages opens the file and brings the line here.
  useEffect(() => {
    if (reveal === undefined) return
    open(reveal.file)
    setCurrent({ file: reveal.file, line: reveal.line })
  }, [reveal, open])

  /** Hand one file's typing to the draft. */
  const stage = useCallback(async (path: string): Promise<boolean> => {
    window.clearTimeout(timers.current.get(path))
    timers.current.delete(path)
    const opened = filesRef.current.get(path)
    if (opened?.state !== 'ready' || opened.buffer.text === opened.buffer.base) return true
    const { base, text } = opened.buffer
    const answer = await changeDraft(folder, identity => stageDraftText(folder, identity, path, base, text))
    if (isRefusal(answer)) {
      console.warn('[paper] the draft refused the source edit', folder, path, answer.reason)
      setStageFailed(true)
      return false
    }
    ownSeq.current = answer.draftSeq
    setStageFailed(false)
    setFiles((map) => {
      const now = map.get(path)
      return now?.state === 'ready' ? new Map(map).set(path, { state: 'ready', buffer: { ...now.buffer, base: text } }) : map
    })
    return true
  }, [folder])
  const flush = useCallback(async (): Promise<boolean> => {
    const paths = [...filesRef.current].flatMap(([path, opened]) =>
      opened.state === 'ready' && opened.buffer.text !== opened.buffer.base ? [path] : [])
    const results = await Promise.all(paths.map(stage))
    return results.every(Boolean)
  }, [stage])
  if (flushRef !== undefined) flushRef.current = flush
  // Closing the pane hands what is typed to the draft rather than losing it.
  useEffect(() => () => { void flush() }, [flush])

  // A change made elsewhere (a card accepted or undone, the draft discarded or saved) shows in files not being typed in.
  useEffect(() => {
    if (draft === undefined || draft.draftSeq === ownSeq.current) return
    for (const [path, opened] of filesRef.current) {
      if (opened.state !== 'ready' || opened.buffer.text !== opened.buffer.base || timers.current.has(path)) continue
      void loadDraftText(folder, path).then((text) => {
        if (text === undefined) return
        setFiles((map) => {
          const now = map.get(path)
          if (now?.state !== 'ready' || now.buffer.text !== now.buffer.base || now.buffer.base === text) return map
          return new Map(map).set(path, { state: 'ready', buffer: { base: text, text } })
        })
      })
    }
  }, [draft?.draftSeq, draft?.baseRevisionId, draft, folder])

  const typing = [...files].flatMap(([path, opened]) =>
    opened.state === 'ready' && opened.buffer.text !== opened.buffer.base ? [path] : [])
  const dirty = typing.length > 0
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  const unsaved = (path: string): boolean => typing.includes(path)
    || (draft?.changes.some(change => change.state === 'active' && change.target.kind === 'latex' && change.target.path === path) ?? false)

  const edit = (path: string, text: string): void => {
    setFiles((map) => {
      const opened = map.get(path)
      return opened?.state === 'ready' ? new Map(map).set(path, { state: 'ready', buffer: { ...opened.buffer, text } }) : map
    })
    window.clearTimeout(timers.current.get(path))
    timers.current.set(path, window.setTimeout(() => { void stage(path) }, STAGE_AFTER_MS))
  }

  const opened = active === undefined ? undefined : files.get(active)
  return (
    <section className={css.root} aria-label={t('source.label')}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 's') { event.preventDefault(); onSave?.() }
      }}>
      <div className={css.bar}>
        <div className={css.tabs} role="tablist">
          {tabs.map(path => (
            <Tooltip key={path} label={path} side="bottom" portal disabled={!path.includes('/')}>
              <button type="button" role="tab" aria-selected={path === active}
                className={clsx(css.tab, path === active && css.tabActive)} onClick={() => { setActive(path) }}>
                {path.split('/').at(-1)}
                {unsaved(path) && <span className={css.dirtyDot} aria-label={t('source.unsaved')} />}
              </button>
            </Tooltip>
          ))}
        </div>
        <div className={css.barActions}>
          <button type="button" className={css.icon} aria-label={t('source.files')} aria-expanded={listOpen}
            onClick={() => { setListOpen(value => !value) }}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            </svg>
          </button>
          <button type="button" className={css.icon} aria-label={t('source.close')} onClick={onClose}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75"
              strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>
        {listOpen && project !== undefined && (
          <ul className={css.fileList}>
            {project.files.map(file => (
              <li key={file.path}>
                <button type="button" className={clsx(css.fileItem, file.path === active && css.fileItemActive)}
                  onClick={() => { open(file.path) }}>
                  {file.path}
                  {file.path === project.main && <span className={css.mainTag}>{t('source.main')}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={css.body}>
        {opened?.state === 'ready' && active !== undefined && (
          <SourceEditor key={active} file={active} buffer={opened.buffer} problems={problems.filter(problem => problem.file === active)}
            currentLine={current?.file === active ? current.line : undefined} revealSeq={reveal?.seq}
            onChange={(text) => { edit(active, text) }}
            onLineClick={(line) => { setCurrent({ file: active, line }); onLineClick(active, line) }}
            onCaretLine={(line) => { onCaretLine?.(active, line) }} t={t} />
        )}
        {opened?.state === 'unreadable' && <p className={css.note}>{t('source.unreadable')}</p>}
        {stageFailed && <p className={css.stageFailed} role="alert">{t('source.stageFailed')}</p>}
      </div>
    </section>
  )
}

/** Keys that move the caret without typing (the pages' outline lets go when the caret leaves its line). */
const CARET_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'])

function SourceEditor({ file, buffer, problems, currentLine, revealSeq, onChange, onLineClick, onCaretLine, t }: {
  readonly file: string
  readonly buffer: Buffer
  readonly problems: readonly CompileProblem[]
  readonly currentLine: number | undefined
  readonly revealSeq: number | undefined
  readonly onChange: (text: string) => void
  readonly onLineClick: (line: number) => void
  readonly onCaretLine: (line: number) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const scroller = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const lines = useMemo(() => latexLines(buffer.text), [buffer.text])
  const problemLines = new Map(problems.flatMap(problem => (problem.line === undefined ? [] : [[problem.line, problem.message] as const])))
  useEffect(() => {
    if (currentLine === undefined) return
    const node = scroller.current
    if (node === null) return
    const top = (currentLine - 1) * LINE_HEIGHT
    if (top < node.scrollTop || top > node.scrollTop + node.clientHeight - LINE_HEIGHT * 2) {
      node.scrollTo({ top: Math.max(0, top - node.clientHeight / 3), behavior: 'smooth' })
    }
  }, [currentLine, revealSeq])
  const lineAtCaret = (): number => {
    const node = area.current
    if (node === null) return 1
    return node.value.slice(0, node.selectionStart).split('\n').length
  }
  return (
    <div ref={scroller} className={css.scroller}>
      <div className={css.sheet} style={{ height: `${lines.length * LINE_HEIGHT + 16}px` }}>
        <ol className={css.gutter} aria-hidden="true">
          {/* The code layer under the textarea takes no pointer, so an error line's message shows on its number. */}
          {lines.map((_, index) => {
            const problem = problemLines.get(index + 1)
            return problem === undefined
              ? <li key={index} className={css.number}>{index + 1}</li>
              : (
                <Tooltip key={index} label={problem} side="right" portal>
                  <li className={clsx(css.number, css.numberError)}><span className={css.errorDot} />{index + 1}</li>
                </Tooltip>
              )
          })}
        </ol>
        <div className={css.code}>
          {currentLine !== undefined && (
            <div className={css.currentLine} style={{ top: `${(currentLine - 1) * LINE_HEIGHT + 8}px` }} aria-hidden="true" />
          )}
          <pre className={css.highlight} aria-hidden="true">
            {lines.map((tokens, index) => (
              <div key={index} className={clsx(css.line, problemLines.has(index + 1) && css.lineError)}>
                {tokens.length === 0 ? '​' : tokens.map((token, at) => (
                  <span key={at} className={token.kind === 'text' ? undefined : css[token.kind]}>{token.text}</span>
                ))}
              </div>
            ))}
          </pre>
          <textarea ref={area} className={css.input} value={buffer.text} wrap="off" spellCheck={false}
            aria-label={t('source.editor', { file })}
            onChange={(event) => { onChange(event.target.value) }}
            onClick={() => { onLineClick(lineAtCaret()) }}
            onKeyUp={(event) => { if (CARET_KEYS.has(event.key)) onCaretLine(lineAtCaret()) }} />
        </div>
      </div>
    </div>
  )
}
