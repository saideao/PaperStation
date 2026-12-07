/**
 * 导入意见 (owner point 9, Max import-reviews 5.2): a whole page like 新审稿 (its top 52px moves the window). First the
 * paper and the version the reviews are about (pages and line numbers count in that one); then the reviews — pasted
 * (the main box, two thirds) or read from a file dropped or picked on the right (.txt .md .docx .pdf, body text only;
 * Word comments and tracked changes are not read and the line says how many were left out); then where they come from
 * (source, name, round, the editor's decision) and 拆分, the first of two confirmations. The whole page takes a drop.
 */
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  discardImport, importReviewText, readPaper, startImportSplit, uiLanguage,
  type ImportText, type PaperSummary, type StartImportSplitRequest,
} from './papers-bridge.ts'
import type { ReviewModel } from './review-bridge.ts'
import { ModelNotice, useReviewModelChoice } from './ModelNotice.tsx'
import { ImportSplit } from './ImportSplit.tsx'
import type { ListedPaper } from './NewReviewPage.tsx'
import type { ImportTarget } from './store.ts'
import page from './MagicRevisePage.module.css'
import css from './ImportReviewsPage.module.css'

/** Props of the page. */
export interface ImportReviewsPageProps extends PropsLocale<'paperpanelPaper'> {
  readonly usePapers: <T>(selector: (papers: readonly ListedPaper[]) => T) => T
  /** Opened from a paper's 「导入的意见」 tab: that paper chosen, maybe on one batch's preview. */
  readonly useTarget: <T>(selector: (target: ImportTarget | null) => T) => T
  /** The analysis was published: the paper's 「导入的意见」 tab on this batch. */
  readonly openResult: (paper: ListedPaper, importId: string) => void
}

/** Where a batch of reviews comes from (only names its tag, Max 5.2). */
export type ImportSource = 'venue' | 'ai' | 'advisor' | 'other'
/** The editor's decision, when there is one. */
export type ImportDecision = 'accept' | 'minor' | 'major' | 'reject'

const SOURCE_KIND: Readonly<Record<ImportSource, NonNullable<StartImportSplitRequest['sourceKind']>>> = {
  venue: 'journal', ai: 'ai', advisor: 'advisor', other: 'other',
}
const DECISION: Readonly<Record<ImportDecision, NonNullable<StartImportSplitRequest['decision']>>> = {
  accept: 'accept', minor: 'minor_revision', major: 'major_revision', reject: 'reject',
}

const SOURCES: readonly ImportSource[] = ['venue', 'ai', 'advisor', 'other']
const DECISIONS: readonly ImportDecision[] = ['accept', 'minor', 'major', 'reject']
const ROUNDS = [1, 2, 3, 4, 5] as const
/** What the upload box reads (the Host's import-text.ts). */
const READABLE = /\.(txt|md|docx|pdf)$/i

interface PaperFacts { readonly summary: PaperSummary; readonly version: number }

/** The upload's outcome under the box: red stays until the next file or paste (Max b7863b6a). */
type ReadNote = { readonly kind: 'read'; readonly file: ImportText } | { readonly kind: 'error'; readonly text: string }

const carriesFiles = (event: { readonly dataTransfer: DataTransfer | null }): boolean =>
  event.dataTransfer?.types.includes('Files') === true

/**
 * @param props - the papers and the locale seat.
 * @returns the page.
 */
export function ImportReviewsPage({ usePapers, useTarget, openResult, t }: ImportReviewsPageProps): ReactNode {
  const papers = usePapers(list => list)
  const [facts, setFacts] = useState<ReadonlyMap<string, PaperFacts>>(new Map())
  const [unreadable, setUnreadable] = useState<ReadonlySet<string>>(new Set())
  const [chosen, setChosen] = useState<ListedPaper>()
  const [revisionId, setRevisionId] = useState<string>()
  const [text, setText] = useState('')
  const [note, setNote] = useState<ReadNote>()
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [source, setSource] = useState<ImportSource>('venue')
  const [name, setName] = useState('')
  const [round, setRound] = useState(1)
  const [decision, setDecision] = useState<ImportDecision | ''>('')
  const [splitting, setSplitting] = useState(false)
  const [failed, setFailed] = useState(false)
  // The split under the page (Kai's block 2) once 拆分 was pressed; the models for it and for the lead reviewer.
  const [importId, setImportId] = useState<string>()
  const [models, setModels] = useState<readonly ReviewModel[]>([])
  // Read again while there is none: a model added in Settings → 模型 turns 拆分 on by itself (Max 6faf4db5).
  const choice = useReviewModelChoice()
  useEffect(() => {
    if (choice === undefined) return
    setModels(choice.selected === undefined ? choice.options : [choice.selected, ...choice.options.filter(m => m !== choice.selected)])
  }, [choice])
  const noModel = choice !== undefined && choice.options.length === 0
  const pasteBox = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const lifetime = new AbortController()
    for (const paper of papers) {
      void (async () => {
        const summary = await readPaper(paper.path)
        const version = Math.max(1, summary.revisions.findIndex(revision => revision.id === summary.currentRevisionId) + 1)
        if (!lifetime.signal.aborted) setFacts(map => new Map(map).set(paper.path, { summary, version }))
      })().catch(() => { if (!lifetime.signal.aborted) setUnreadable(set => new Set(set).add(paper.path)) })
    }
    return () => { lifetime.abort() }
  }, [papers])
  // While files are dragged over the window the upload box says so; the whole page takes the drop (Max 5.2).
  useEffect(() => {
    const onEnter = (event: globalThis.DragEvent): void => { if (carriesFiles(event)) setDragging(true) }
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
  // A paper's 「导入的意见」 tab sent us here: choose it (by its folder) and open the batch it named.
  const target = useTarget(value => value)
  const [followed, setFollowed] = useState(0)
  useEffect(() => {
    if (target === null || target.seq === followed) return
    const paper = papers.find(row => row.path === target.path || facts.get(row.path)?.summary.folder === target.path)
    if (paper === undefined) return
    setFollowed(target.seq)
    setChosen(paper)
    setRevisionId(undefined)
    setImportId(target.importId)
  }, [target, followed, papers, facts])
  const known = chosen === undefined ? undefined : facts.get(chosen.path)
  const read = async (file?: File): Promise<void> => {
    if (reading) return
    if (file !== undefined && !READABLE.test(file.name)) {
      setNote({ kind: 'error', text: t('import.unsupported') })
      return
    }
    setReading(true)
    try {
      const value = await importReviewText(file)
      if (value === null) return
      if (value === 'unsupported') setNote({ kind: 'error', text: t('import.unsupported') })
      else if (value === 'too-large') setNote({ kind: 'error', text: t('import.tooLarge') })
      else if (value === 'no-text') setNote({ kind: 'error', text: t('import.noText') })
      else {
        setText(value.text)
        setNote({ kind: 'read', file: value })
      }
    } catch (error) {
      console.warn('[import] cannot read the file', error)
      setNote({ kind: 'error', text: t('import.unsupported') })
    } finally {
      setReading(false)
    }
  }
  const onDragOver = (event: DragEvent<HTMLDivElement>): void => {
    if (!carriesFiles(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file === undefined) setNote({ kind: 'error', text: t('import.unsupported') })
    else void read(file)
  }
  const missing = known === undefined ? t('import.needPaper') : text.trim() === '' ? t('import.needText') : undefined
  const ready = missing === undefined && models[0] !== undefined && !splitting
  const start = async (): Promise<void> => {
    const model = models[0]
    if (!ready || known === undefined || model === undefined) return
    setSplitting(true)
    setFailed(false)
    try {
      const { importId: id } = await startImportSplit({
        folder: known.summary.folder, revisionId: revisionId ?? known.summary.currentRevisionId, text,
        sourceKind: SOURCE_KIND[source], round, model: { provider: model.provider, model: model.model },
        ...(name.trim() === '' ? {} : { venue: name.trim() }),
        ...(decision === '' ? {} : { decision: DECISION[decision] }),
        // Our titles follow the interface language, not the reviews' (Max 5a6f7d35, Kai 2265e33f).
        language: uiLanguage(),
      })
      setImportId(id)
    } catch (error) {
      console.warn('[import] cannot split', error)
      setFailed(true)
    } finally {
      setSplitting(false)
    }
  }
  return (
    <div className={page.page} onDragOver={onDragOver} onDrop={onDrop}>
      <div className={page.column}>
        <h1 className={page.title}>{t('import.title')}</h1>
        <p className={page.lede}>{t('import.lede')}</p>
        <p className={page.label}><span className={css.step}>1</span>{t('import.paper')}</p>
        {known === undefined || chosen === undefined
          ? <PaperList papers={papers} facts={facts} unreadable={unreadable} t={t}
            onChoose={(paper) => { setChosen(paper); setRevisionId(undefined) }} />
          : (
            <div className={clsx(page.card, css.paperCard)}>
              <span className={page.cardName}>{known.summary.name}</span>
              <label className={css.version}>
                {t('import.version')}
                <select className={page.select} value={revisionId ?? known.summary.currentRevisionId}
                  onChange={(event) => { setRevisionId(event.target.value) }}>
                  {known.summary.revisions.map((revision, index) => (
                    <option key={revision.id} value={revision.id}>{t('import.versionN', { n: index + 1 })}</option>
                  ))}
                </select>
              </label>
              <button type="button" className={page.link} onClick={() => { setChosen(undefined) }}>{t('import.changePaper')}</button>
            </div>
          )}
        <p className={css.hint}>{t('import.versionHint')}</p>
        <p className={page.label}><span className={css.step}>2</span>{t('import.reviews')}</p>
        {note?.kind === 'read' && (
          <p className={css.readLine}>
            {t('import.read', { name: note.file.name, chars: note.file.chars.toLocaleString() })}
            {(note.file.comments > 0 || note.file.revisions > 0) && (
              <span className={css.unread}>{unreadText(note.file, t)}</span>
            )}
          </p>
        )}
        <div className={css.inputs}>
          <textarea ref={pasteBox} className={css.paste} value={text} placeholder={t('import.pastePlaceholder')}
            aria-label={t('import.reviews')}
            onChange={(event) => {
              setText(event.target.value)
              if (note?.kind === 'error') setNote(undefined)
            }} />
          <button type="button" className={css.upload} data-dragging={dragging || undefined} disabled={reading}
            onClick={() => { void read() }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" />
              <path d="M12 18v-6" /><path d="m9 15 3-3 3 3" />
            </svg>
            <b>{dragging ? t('newReview.release') : t('import.upload')}</b>
            <small>{t('import.uploadFormats')}</small>
            <small>{t('import.bodyOnly')}</small>
          </button>
        </div>
        {note?.kind === 'error' && <p className={css.error} role="alert">{note.text}</p>}
        <div className={css.fields}>
          <label className={css.field}>
            {t('import.source')}
            <select className={page.select} value={source} onChange={(event) => { setSource(event.target.value as ImportSource) }}>
              {SOURCES.map(value => <option key={value} value={value}>{t(`import.source.${value}`)}</option>)}
            </select>
          </label>
          <label className={css.field}>
            {t('import.name')}
            <input className={css.nameInput} value={name} placeholder={t(`import.namePlaceholder.${source}`)}
              onChange={(event) => { setName(event.target.value) }} />
          </label>
          <label className={css.field}>
            {t('import.round')}
            <select className={page.select} value={round} onChange={(event) => { setRound(Number(event.target.value)) }}>
              {ROUNDS.map(value => <option key={value} value={value}>{t('import.roundN', { n: value })}</option>)}
            </select>
          </label>
          {source === 'venue' && (
            <label className={css.field}>
              {t('import.decision')}
              <select className={page.select} value={decision} onChange={(event) => { setDecision(event.target.value as ImportDecision | '') }}>
                <option value="">{t('import.decision.none')}</option>
                {DECISIONS.map(value => <option key={value} value={value}>{t(`import.decision.${value}`)}</option>)}
              </select>
            </label>
          )}
        </div>
        {failed && <p className={page.refused} role="alert">{t('import.splitFailed')}</p>}
        {/* Once split, the section below carries 重新拆分; this bar goes. */}
        {importId === undefined && noModel && (
          <div className={css.notice}><ModelNotice text={t('model.add.import')} action={t('model.add.action')} /></div>
        )}
        {importId === undefined && <div className={page.footer}>
          <span className={page.spacer} />
          <span className={page.hint}>{t('import.splitCost')}</span>
          {/* With a missing input the button stays hoverable for its reason: aria-disabled, and the click does nothing. */}
          <Tooltip label={missing ?? ''} side="top" disabled={missing === undefined}>
            <button type="button" className={page.primary} disabled={!ready && missing === undefined}
              aria-disabled={missing === undefined ? undefined : 'true'} onClick={() => { if (ready) void start() }}>
              {splitting ? t('import.splitting') : t('import.split')}
            </button>
          </Tooltip>
        </div>}
        {importId !== undefined && known !== undefined && (
          <ImportSplit key={importId} folder={known.summary.folder} importId={importId} models={models} t={t}
            onAnalysed={(id) => { if (chosen !== undefined) openResult(chosen, id) }}
            onDecision={(found) => {
              // The letter said it (「Decision: Minor revision」): fill the dropdown unless the author chose one.
              const back: Record<typeof found, ImportDecision> = { accept: 'accept', minor_revision: 'minor', major_revision: 'major', reject: 'reject' }
              setDecision(current => (current === '' ? back[found] : current))
            }}
            onResplit={() => {
              // The batch split before is let go (it was never analysed), then the same text is split again.
              void discardImport(known.summary.folder, importId).catch(() => undefined).then(start)
            }}
            onPasteAgain={() => {
              void discardImport(known.summary.folder, importId).catch(() => undefined)
              setImportId(undefined)
              pasteBox.current?.focus()
            }} />
        )}
      </div>
    </div>
  )
}

/** 「里面有 N 条批注、M 处修订没读，这次只读正文」, leaving out a part that is 0 (Max b7863b6a). */
function unreadText(file: ImportText, t: PropsLocale<'paperpanelPaper'>['t']): string {
  const parts = [
    ...(file.comments > 0 ? [t('import.unreadComments', { n: file.comments })] : []),
    ...(file.revisions > 0 ? [t('import.unreadRevisions', { n: file.revisions })] : []),
  ]
  return t('import.unread', { what: parts.join(t('import.listSeparator')) })
}

/** The papers here, each with 「选这篇」. */
function PaperList({ papers, facts, unreadable, onChoose, t }: {
  readonly papers: readonly ListedPaper[]
  readonly facts: ReadonlyMap<string, PaperFacts>
  readonly unreadable: ReadonlySet<string>
  readonly onChoose: (paper: ListedPaper) => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  if (papers.length === 0) return <p className={page.empty}>{t('import.noPapers')}</p>
  return (
    <ul className={page.list}>
      {papers.map((paper) => {
        const known = facts.get(paper.path)
        return (
          <li key={paper.path} className={page.row}>
            <span className={page.name}>{known?.summary.name ?? paper.title}</span>
            {known !== undefined && <small className={page.facts}>{t('import.versionN', { n: known.version })}</small>}
            {known === undefined && unreadable.has(paper.path) && <small className={page.facts}>{t('newReview.unreadable')}</small>}
            <button type="button" className={page.outline} disabled={known === undefined} onClick={() => { onChoose(paper) }}>
              {t('import.choose')}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
