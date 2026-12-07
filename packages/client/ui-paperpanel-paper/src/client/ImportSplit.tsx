/**
 * 导入意见, the split under the import page (Max import-reviews 5.3, 540bbdf5): while it runs, one line 「正在拆分 ·
 * 已用 32 秒 · ¥0.01 · 停下」 over three grey bars; then the preview — one foldable group per reviewer (avatar in the
 * reviewer colours, ink 「E」 / 「AC」 for the editor and AC, 「师」 for an advisor, the 「没拆开」 group last on amber with
 * 「?」), each comment with 局部 / 整体, the reviewer's location clues and his words verbatim; ⋯ merges with the one
 * before, cuts at the selection, moves it to another reviewer or deletes it. A paragraph left 「没拆开」 is cut by
 * selecting a passage and 「拆成一条」. Every edit sends the whole draft back (Kai's updateImportDraft); one that would
 * change the reviewer's words is refused, said in red under that comment, and undone. Below: the lead reviewer's model,
 * a note, and 开始分析 (the second confirmation; Kai's blocks 3–4).
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import clsx from 'clsx'
import { MenuItemButton, MenuSurface, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  cancelImportAnalysis, cancelImportSplit, DECLINED_ALIAS, importAnalysisProgress, importCoverage, importDraft, importSplitProgress,
  refLabel, startImportAnalysis, uiLanguage, UNSPLIT_ALIAS, updateImportDraft,
  type ImportAnalysisProgress, type ImportCoverage, type ImportDraft, type ImportDraftComment, type ImportDraftReviewer,
  type ImportSplitProgress, type ImportVerdict,
} from './papers-bridge.ts'
import { reviewTokens, type ReviewModel, type TokenUse } from './review-bridge.ts'
import { AREA_CHAIR_MARK, reviewerColor } from './reviewers.tsx'
import page from './MagicRevisePage.module.css'
import { PagePicturesLine } from './ReviewProgressView.tsx'
import css from './ImportSplit.module.css'
import { TokenCount } from './TokenCount.tsx'
import { ModelPicker, modelKey, reviewGroups } from './ModelPicker.tsx'


/** Which group a reviewer is: a real one, 没拆开 (amber), or 没当成意见 (grey, last). */
function kindOf(reviewer: ImportDraftReviewer): 'real' | 'unsplit' | 'notComment' {
  const { alias } = reviewer.external_reviewer
  return alias === UNSPLIT_ALIAS ? 'unsplit' : alias === DECLINED_ALIAS ? 'notComment' : 'real'
}

type T = PropsLocale<'paperpanelPaper'>['t']

/** Props of the split section. */
export interface ImportSplitProps extends PropsLocale<'paperpanelPaper'> {
  readonly folder: string
  readonly importId: string
  readonly models: readonly ReviewModel[]
  /** 重新拆分 / 重试: split the same text again. */
  readonly onResplit: () => void
  /** 换一段再贴: back to the paste box, the text kept. */
  readonly onPasteAgain: () => void
  /** The analysis was published (completed or partial): open its results in the paper's 「导入的意见」 tab. */
  readonly onAnalysed: (importId: string) => void
  /** The split read the editor's decision from the letter (config.decision): the page fills its dropdown (Kai b3f0cd11). */
  readonly onDecision?: ((decision: NonNullable<ImportDraft['config']['decision']>) => void) | undefined
}

/**
 * @param props - the import, the models, the actions and the locale seat.
 * @returns the section.
 */
export function ImportSplit({ folder, importId, models, onResplit, onPasteAgain, onAnalysed, onDecision, t }: ImportSplitProps): ReactNode {
  const [progress, setProgress] = useState<ImportSplitProgress>()
  const [tokens, setTokens] = useState<TokenUse>()
  const [draft, setDraft] = useState<ImportDraft>()
  const [stopping, setStopping] = useState(false)
  useEffect(() => {
    let live = true
    let timer: number | undefined
    const poll = async (): Promise<void> => {
      try {
        const value = await importSplitProgress(importId)
        if (!live) return
        setProgress(value)
        void reviewTokens(value.taskId).then((use) => { if (live && use !== undefined) setTokens(use) }, () => undefined)
        if (value.status === 'running') timer = window.setTimeout(() => { void poll() }, 1000)
        else if (value.status === 'editable') {
          const loaded = await importDraft(folder, importId)
          setDraft(loaded)
          if (loaded.config.decision !== undefined) onDecision?.(loaded.config.decision)
        }
      } catch (error) {
        console.warn('[import] cannot read the split', error)
        if (live) timer = window.setTimeout(() => { void poll() }, 3000)
      }
    }
    void poll()
    return () => { live = false; window.clearTimeout(timer) }
  }, [folder, importId])
  if (progress === undefined || progress.status === 'running') {
    const seconds = Math.round((progress?.elapsedMs ?? 0) / 1000)
    return (
      <section className={css.section} aria-busy="true">
        <p className={css.runLine}>
          {t('split.running', { seconds })}
          {tokens !== undefined && <span> · <TokenCount use={tokens} t={t} /></span>}
          <button type="button" className={css.textButton} disabled={stopping}
            onClick={() => {
              setStopping(true)
              void cancelImportSplit(importId).catch((error: unknown) => { console.warn('[import] cannot stop', error) })
            }}>{t('split.stop')}</button>
        </p>
        <div className={css.skeleton} aria-hidden="true"><span /><span /><span /></div>
      </section>
    )
  }
  if (progress.status === 'empty') {
    return (
      <section className={clsx(css.section, css.emptyBox)}>
        <p className={css.emptyTitle}>{t('split.empty')}</p>
        {progress.emptyReason !== undefined && <p className={css.emptyReason}>{progress.emptyReason}</p>}
        <button type="button" className={page.outline} onClick={onPasteAgain}>{t('split.pasteAgain')}</button>
      </section>
    )
  }
  if (progress.status === 'failed') return <SplitFailed error={progress.error} onRetry={onResplit} t={t} />
  if (progress.status === 'cancelled') {
    return (
      <section className={css.section}>
        <p className={css.runLine}>
          <span className={css.grey}>{t('split.cancelled')}</span>
          <button type="button" className={css.textButton} onClick={onResplit}>{t('split.resplit')}</button>
        </p>
      </section>
    )
  }
  if (draft === undefined) return null
  return <SplitPreview folder={folder} importId={importId} draft={draft} onDraft={setDraft} models={models}
    onResplit={onResplit} onAnalysed={onAnalysed} t={t} />
}

function SplitFailed({ error, onRetry, t }: {
  readonly error: string | undefined
  readonly onRetry: () => void
  readonly t: T
}): ReactNode {
  const [open, setOpen] = useState(false)
  return (
    <section className={css.section}>
      <p className={css.runLine}>
        <span className={css.red}>{t('split.failed')}</span>
        {error !== undefined && (
          <button type="button" className={css.textButton} aria-expanded={open} onClick={() => { setOpen(value => !value) }}>
            {t('split.why')}
          </button>
        )}
        <button type="button" className={css.textButton} onClick={onRetry}>{t('split.retry')}</button>
      </p>
      {open && error !== undefined && <pre className={css.errorText}>{error}</pre>}
    </section>
  )
}

/** How a reviewer's avatar reads: a number in his colour, ink 「E」 / 「AC」, 「师」, 「AI」, or the amber 「?」. */
interface Avatar { readonly mark: string; readonly style?: CSSProperties; readonly kind: string }

function avatarOf(reviewer: ImportDraftReviewer, index: number, t: T): Avatar {
  const { role, alias } = reviewer.external_reviewer
  if (alias === UNSPLIT_ALIAS) return { mark: '?', kind: 'unsplit' }
  if (role === 'editor') return { mark: 'E', kind: 'ink' }
  if (role === 'ac' || role === 'meta_reviewer') return { mark: AREA_CHAIR_MARK, kind: 'ink' }
  if (role === 'advisor') return { mark: t('import.advisorMark'), kind: 'ink' }
  if (role === 'ai') return { mark: 'AI', kind: 'ink' }
  return { mark: String(index), style: { background: reviewerColor(index) }, kind: 'reviewer' }
}

/** Real reviewers first, then 没拆开, then 没当成意见 last (Max 540bbdf5, cfac35c0). */
function ordered(reviewers: readonly ImportDraftReviewer[]): readonly ImportDraftReviewer[] {
  return (['real', 'unsplit', 'notComment'] as const).flatMap(kind => reviewers.filter(r => kindOf(r) === kind))
}

/** Trim a range of the source so a comment never starts or ends on whitespace. */
function trimmed(source: string, start: number, end: number): { readonly start: number; readonly end: number } {
  let a = start
  let b = end
  while (a < b && /\s/u.test(source[a] ?? '')) a += 1
  while (b > a && /\s/u.test(source[b - 1] ?? '')) b -= 1
  return { start: a, end: b }
}

let serial = 0
const freshId = (base: string): string => `${base}-${Date.now().toString(36)}${(serial += 1).toString(36)}`

/** A comment cut to `range` of the source, its words that slice. */
function cut(source: string, issue: ImportDraftComment, range: { readonly start: number; readonly end: number },
  id: string): ImportDraftComment {
  return { ...issue, id, original_range: range, original_text: source.slice(range.start, range.end) }
}

function SplitPreview({ folder, importId, draft, onDraft, models, onResplit, onAnalysed, t }: {
  readonly folder: string
  readonly importId: string
  readonly draft: ImportDraft
  readonly onDraft: (draft: ImportDraft) => void
  readonly models: readonly ReviewModel[]
  readonly onResplit: () => void
  readonly onAnalysed: (importId: string) => void
  readonly t: T
}): ReactNode {
  // A reviewer whose comments all went elsewhere is not shown or counted.
  const reviewers = ordered(draft.reviewers).filter(r => r.issues.length > 0)
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(reviewers.slice(0, 1).map(r => r.external_reviewer.id)))
  const [refused, setRefused] = useState<string>()
  const [model, setModel] = useState<ReviewModel | undefined>(models[0])
  const [note, setNote] = useState('')
  const [starting, setStarting] = useState(false)
  useEffect(() => { if (model === undefined && models[0] !== undefined) setModel(models[0]) }, [models, model])
  const source = draft.source_text
  const total = draft.reviewers.filter(r => kindOf(r) === 'real').reduce((sum, r) => sum + r.issues.length, 0)
  const people = reviewers.filter(r => kindOf(r) === 'real').length
  // 「原文 N 段，已拆 M 段 …」 from the service, asked again after every edit (Kai 59893f0f).
  const [coverage, setCoverage] = useState<ImportCoverage>()
  useEffect(() => {
    let live = true
    void importCoverage(folder, importId).then((value) => { if (live) setCoverage(value) }, (error: unknown) => {
      console.warn('[import] cannot read the coverage', error)
    })
    return () => { live = false }
  }, [folder, importId, draft])
  // 开始分析: the lead reviewer's run; the draft is locked while it goes (Max bffceaae).
  const [analysis, setAnalysis] = useState<ImportAnalysisProgress>()
  const [analysisTokens, setAnalysisTokens] = useState<TokenUse>()
  const [analysisError, setAnalysisError] = useState(false)
  const locked = analysis?.status === 'running' || starting
  useEffect(() => {
    if (analysis?.status !== 'running') return
    let live = true
    const timer = window.setTimeout(() => {
      void importAnalysisProgress(importId).then((value) => {
        if (!live) return
        setAnalysis(value)
        void reviewTokens(value.taskId).then((use) => { if (live && use !== undefined) setAnalysisTokens(use) }, () => undefined)
        if (value.status === 'completed' || value.status === 'partial') onAnalysed(importId)
      }, (error: unknown) => { console.warn('[import] cannot read the analysis', error) })
    }, 1000)
    return () => { live = false; window.clearTimeout(timer) }
  }, [analysis, importId, onAnalysed])
  // Every edit saves the whole draft; a refused one (the words would change) is said under that comment and undone.
  const save = useCallback(async (next: readonly ImportDraftReviewer[], at: string) => {
    setRefused(undefined)
    try {
      onDraft(await updateImportDraft(folder, importId, next))
    } catch (error) {
      console.warn('[import] the edit was refused', error)
      setRefused(at)
    }
  }, [folder, importId, onDraft])
  const replace = (reviewerId: string, issues: readonly ImportDraftComment[]): readonly ImportDraftReviewer[] =>
    draft.reviewers.map(r => (r.external_reviewer.id === reviewerId ? { ...r, issues } : r))
  const actions: IssueActions = {
    scope: (reviewer, issue, scope) => {
      void save(replace(reviewer.external_reviewer.id, reviewer.issues.map(i => (i.id === issue.id ? { ...i, scope } : i))), issue.id)
    },
    mergeUp: (reviewer, issue) => {
      const at = reviewer.issues.findIndex(i => i.id === issue.id)
      const before = reviewer.issues[at - 1]
      if (before === undefined) return
      const range = {
        start: Math.min(before.original_range.start, issue.original_range.start),
        end: Math.max(before.original_range.end, issue.original_range.end),
      }
      const merged = { ...cut(source, before, range, before.id), refs: [...before.refs, ...issue.refs] }
      const issues = reviewer.issues.flatMap(i => (i.id === before.id ? [merged] : i.id === issue.id ? [] : [i]))
      void save(replace(reviewer.external_reviewer.id, issues), issue.id)
    },
    cutAt: (reviewer, issue, offset) => {
      const start = issue.original_range.start
      const first = trimmed(source, start, start + offset)
      const second = trimmed(source, start + offset, issue.original_range.end)
      if (first.end <= first.start || second.end <= second.start) return
      void save(replace(reviewer.external_reviewer.id, reviewer.issues.flatMap(i => (i.id === issue.id
        ? [cut(source, i, first, i.id), { ...cut(source, i, second, freshId(i.id)), refs: [] }]
        : [i]))), issue.id)
    },
    makeOne: (reviewer, issue, from, to) => {
      // 没拆开: the selected passage becomes a comment of its own (with the first real reviewer); the rest stays.
      const start = issue.original_range.start
      const picked = trimmed(source, start + from, start + to)
      if (picked.end <= picked.start) return
      const rest = [trimmed(source, start, picked.start), trimmed(source, picked.end, issue.original_range.end)]
        .filter(range => range.end > range.start)
        .map((range, index) => cut(source, issue, range, index === 0 ? issue.id : freshId(issue.id)))
      const made: ImportDraftComment = { ...cut(source, issue, picked, freshId(issue.id)), split_status: 'verbatim', refs: [] }
      const target = draft.reviewers.find(r => kindOf(r) === 'real') ?? reviewer
      const next = draft.reviewers.map((r) => {
        let issues = r.issues
        if (r.external_reviewer.id === reviewer.external_reviewer.id) issues = issues.flatMap(i => (i.id === issue.id ? rest : [i]))
        if (r.external_reviewer.id === target.external_reviewer.id) issues = [...issues, made]
        return { ...r, issues }
      })
      void save(next, issue.id)
    },
    move: (reviewer, issue, toId) => {
      const next = draft.reviewers.map((r) => {
        if (r.external_reviewer.id === reviewer.external_reviewer.id) return { ...r, issues: r.issues.filter(i => i.id !== issue.id) }
        if (r.external_reviewer.id === toId) return { ...r, issues: [...r.issues, issue] }
        return r
      })
      void save(next, issue.id)
    },
    remove: (reviewer, issue) => {
      void save(replace(reviewer.external_reviewer.id, reviewer.issues.filter(i => i.id !== issue.id)), issue.id)
    },
  }
  const rename = (reviewer: ImportDraftReviewer, alias: string): void => {
    const value = alias.trim()
    if (value === '' || value === reviewer.external_reviewer.alias) return
    void save(draft.reviewers.map(r => (r.external_reviewer.id === reviewer.external_reviewer.id
      ? { ...r, external_reviewer: { ...r.external_reviewer, alias: value } }
      : r)), reviewer.external_reviewer.id)
  }
  let number = 0
  return (
    <section className={css.section}>
      <div className={css.previewHead}>
        <span className={css.previewTitle}>{t('split.result', { reviewers: people, comments: total })}</span>
        {/* Paragraphs of the source: the ones comments cover, plus those left in 没拆开 (Max 49420528). */}
        {coverage !== undefined && (
          <span className={css.coverage}>
            {t('split.coverage', { all: coverage.paragraphs, done: coverage.split })}
            {coverage.unsplit > 0 && <span className={css.coverageShort}>{t('split.coverageLeft', { n: coverage.unsplit })}</span>}
            {coverage.declined > 0 && <span>{t('split.coverageNotComment', { n: coverage.declined })}</span>}
          </span>
        )}
        <span className={page.spacer} />
        <button type="button" className={css.textButton} onClick={onResplit}>{t('split.resplit')}</button>
      </div>
      {reviewers.map((reviewer) => {
        const kind = kindOf(reviewer)
        const unsplit = kind !== 'real'
        if (!unsplit) number += 1
        const avatar = avatarOf(reviewer, number, t)
        const id = reviewer.external_reviewer.id
        const expanded = open.has(id)
        return (
          <div key={id}
            className={clsx(css.group, kind === 'unsplit' && css.groupUnsplit, kind === 'notComment' && css.groupNotComment)}>
            <div className={css.groupHead}>
              <button type="button" className={css.fold} aria-expanded={expanded}
                aria-label={expanded ? t('split.fold') : t('split.unfold')}
                onClick={() => {
                  setOpen((set) => {
                    const next = new Set(set)
                    if (next.has(id)) next.delete(id)
                    else next.add(id)
                    return next
                  })
                }}>
                <span className={clsx(css.chevron, expanded && css.chevronOpen)} aria-hidden="true">▸</span>
              </button>
              {kind !== 'notComment' && (
                <span className={clsx(css.avatar, css[`avatar_${avatar.kind}`])} style={avatar.style} aria-hidden="true">{avatar.mark}</span>
              )}
              {unsplit
                ? <span className={css.alias}>{kind === 'unsplit' ? t('split.unsplitName') : t('split.notCommentName')}</span>
                : <AliasInput alias={reviewer.external_reviewer.alias} label={t('split.rename')} disabled={locked}
                  onRename={(value) => { rename(reviewer, value) }} />}
              <span className={css.count}>
                {unsplit ? t('split.paragraphs', { n: reviewer.issues.length }) : t('split.comments', { n: reviewer.issues.length })}
              </span>
              {kind === 'notComment' && <span className={css.count}>{t('split.notCommentHint')}</span>}
              {reviewer.external_reviewer.score !== undefined && <span className={css.count}>{reviewer.external_reviewer.score}</span>}
            </div>
            {refused === id && <p className={css.red}>{t('split.refused')}</p>}
            {expanded && (
              <div className={css.issues}>
                {kind === 'unsplit' && reviewer.issues.length > 0 && <p className={css.unsplitNote}>{t('split.unsplitNote')}</p>}
                {reviewer.issues.map((issue, index) => (
                  <IssueCard key={issue.id} reviewer={reviewer} issue={issue} index={index} unsplit={unsplit}
                    others={draft.reviewers.filter(r => r.external_reviewer.id !== id && kindOf(r) === 'real')} actions={actions}
                    refused={refused === issue.id} locked={locked} t={t} />
                ))}
              </div>
            )}
          </div>
        )
      })}
      {analysis !== undefined && <AnalysisLine progress={analysis} tokens={analysisTokens} t={t}
        onStop={() => { void cancelImportAnalysis(importId).catch((error: unknown) => { console.warn('[import] cannot stop', error) }) }}
        onOpen={() => { onAnalysed(importId) }} />}
      {analysisError && <p className={css.red} role="alert">{t('analysis.cannotStart')}</p>}
      <div className={css.analyzeRow}>
        <label className={css.field}>
          {t('split.leadModel')}
          <ModelPicker className={page.select} label={t('split.leadModel')} groups={reviewGroups(models, t)} up
            value={model === undefined ? undefined : modelKey(model)} t={t}
            onChange={(key) => { setModel(models.find(m => modelKey(m) === key)) }} />
        </label>
        <label className={clsx(css.field, css.noteField)}>
          {t('split.note')}
          <input className={css.noteInput} value={note} placeholder={t('split.notePlaceholder')} onChange={(event) => { setNote(event.target.value) }} />
        </label>
      </div>
      <div className={page.footer}>
        <span className={page.spacer} />
        <span className={page.hint}>{t('split.analyzeCost')}</span>
        <button type="button" className={page.primary} disabled={model === undefined || locked}
          onClick={() => {
            if (model === undefined) return
            setStarting(true)
            setAnalysisError(false)
            void startImportAnalysis({
              folder, importId, model: { provider: model.provider, model: model.model }, language: uiLanguage(),
              ...(note.trim() === '' ? {} : { authorNotes: note.trim() }),
            }).then(() => importAnalysisProgress(importId)).then(setAnalysis, (error: unknown) => {
              console.warn('[import] cannot start the analysis', error)
              setAnalysisError(true)
            }).finally(() => { setStarting(false) })
          }}>{t('split.analyze')}</button>
      </div>
    </section>
  )
}

function AliasInput({ alias, label, disabled, onRename }: {
  readonly alias: string
  readonly label: string
  readonly disabled: boolean
  readonly onRename: (value: string) => void
}): ReactNode {
  const [value, setValue] = useState(alias)
  useEffect(() => { setValue(alias) }, [alias])
  return (
    <input className={css.aliasInput} value={value} aria-label={label} size={Math.max(4, value.length)} disabled={disabled}
      onChange={(event) => { setValue(event.target.value) }}
      onBlur={() => { onRename(value) }}
      onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { setValue(alias); event.currentTarget.blur() } }} />
  )
}

interface IssueActions {
  readonly scope: (reviewer: ImportDraftReviewer, issue: ImportDraftComment, scope: 'local' | 'global') => void
  readonly mergeUp: (reviewer: ImportDraftReviewer, issue: ImportDraftComment) => void
  readonly cutAt: (reviewer: ImportDraftReviewer, issue: ImportDraftComment, offset: number) => void
  readonly makeOne: (reviewer: ImportDraftReviewer, issue: ImportDraftComment, from: number, to: number) => void
  readonly move: (reviewer: ImportDraftReviewer, issue: ImportDraftComment, toId: string) => void
  readonly remove: (reviewer: ImportDraftReviewer, issue: ImportDraftComment) => void
}

/** Where the selection sits inside the words block, as offsets into its text; undefined when it is not inside. */
function selectionIn(node: HTMLElement | null): { readonly from: number; readonly to: number } | undefined {
  const selection = window.getSelection()
  if (node === null || selection === null || selection.rangeCount === 0) return undefined
  const range = selection.getRangeAt(0)
  if (!node.contains(range.startContainer) || !node.contains(range.endContainer)) return undefined
  const before = document.createRange()
  before.selectNodeContents(node)
  before.setEnd(range.startContainer, range.startOffset)
  const from = before.toString().length
  return { from, to: from + range.toString().length }
}

function IssueCard({ reviewer, issue, index, unsplit, others, actions, refused, locked, t }: {
  readonly reviewer: ImportDraftReviewer
  readonly issue: ImportDraftComment
  readonly index: number
  readonly unsplit: boolean
  readonly others: readonly ImportDraftReviewer[]
  readonly actions: IssueActions
  readonly refused: boolean
  /** The lead reviewer is reading: nothing can be changed (「主审在看，先别改」). */
  readonly locked: boolean
  readonly t: T
}): ReactNode {
  const words = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState(false)
  const [picked, setPicked] = useState<{ readonly from: number; readonly to: number }>()
  const [long, setLong] = useState(true)
  useEffect(() => {
    if (!menu) return
    const close = (): void => { setMenu(false) }
    window.addEventListener('pointerdown', close)
    return () => { window.removeEventListener('pointerdown', close) }
  }, [menu])
  const onSelect = (): void => {
    const at = selectionIn(words.current)
    setPicked(at !== undefined && at.to > at.from ? at : undefined)
  }
  const lines = issue.original_text.split('\n').length
  return (
    <article className={clsx(css.card, unsplit && css.cardUnsplit)}>
      <div className={css.cardHead}>
        <span className={css.cardNumber}>{unsplit ? t('split.paragraphN', { n: index + 1 }) : t('split.commentN', { n: index + 1 })}</span>
        {!unsplit && (
          // Locked, the select and ⋯ stay hoverable for the reason: aria-disabled, with opening and changes blocked.
          <Tooltip label={t('analysis.locked')} side="top" disabled={!locked}>
            <select className={css.scope} value={issue.scope} aria-label={t('split.scope')} aria-disabled={locked ? 'true' : undefined}
              onMouseDown={(event) => { if (locked) event.preventDefault() }}
              onKeyDown={(event) => { if (locked && event.key !== 'Tab') event.preventDefault() }}
              onChange={(event) => { if (!locked) actions.scope(reviewer, issue, event.target.value as 'local' | 'global') }}>
              <option value="local">{t('split.local')}</option>
              <option value="global">{t('split.global')}</option>
            </select>
          </Tooltip>
        )}
        {issue.refs.filter(ref => ref.label.trim() !== '').map(ref => (
          <span key={`${ref.kind}:${ref.label}`} className={css.ref}>{refLabel(ref, t)}</span>
        ))}
        {issue.reviewer_severity !== undefined && <span className={css.ref}>{issue.reviewer_severity}</span>}
        <span className={page.spacer} />
        <div className={css.menuAnchor}>
          <Tooltip label={locked ? t('analysis.locked') : t('split.more')} side="top">
            <button type="button" className={css.more} aria-haspopup="menu" aria-expanded={menu} aria-label={t('split.more')}
              aria-disabled={locked ? 'true' : undefined}
              onPointerDown={(event) => { event.stopPropagation() }}
              onClick={() => { if (!locked) setMenu(value => !value) }}>⋯</button>
          </Tooltip>
          {menu && (
            <MenuSurface compact role="menu" className={css.menu} onPointerDown={(event) => { event.stopPropagation() }}>
              <MenuItemButton disabled={index === 0} onSelect={() => { setMenu(false); actions.mergeUp(reviewer, issue) }}>
                {t('split.mergeUp')}
              </MenuItemButton>
              <MenuItemButton disabled={picked === undefined} disabledReason={t('split.cutHint')}
                onSelect={() => { setMenu(false); if (picked !== undefined) actions.cutAt(reviewer, issue, picked.from) }}>
                {t('split.cutHere')}
              </MenuItemButton>
              {others.map(r => (
                <MenuItemButton key={r.external_reviewer.id}
                  onSelect={() => { setMenu(false); actions.move(reviewer, issue, r.external_reviewer.id) }}>
                  {t('split.moveTo', { name: r.external_reviewer.alias })}
                </MenuItemButton>
              ))}
              <MenuItemButton danger separatorBefore onSelect={() => { setMenu(false); actions.remove(reviewer, issue) }}>
                {t('split.delete')}
              </MenuItemButton>
            </MenuSurface>
          )}
        </div>
      </div>
      <div ref={words} className={clsx(css.words, long && lines > 6 && css.wordsFolded)} onMouseUp={onSelect} onKeyUp={onSelect}>
        {issue.original_text}
      </div>
      {lines > 6 && (
        <button type="button" className={css.textButton} onClick={() => { setLong(value => !value) }}>
          {long ? t('split.showAll') : t('split.showLess')}
        </button>
      )}
      {unsplit && picked !== undefined && !locked && (
        <button type="button" className={css.makeOne} onClick={() => { actions.makeOne(reviewer, issue, picked.from, picked.to); setPicked(undefined) }}>
          {t('split.makeOne')}
        </button>
      )}
      {refused && <p className={css.red} role="alert">{t('split.refused')}</p>}
    </article>
  )
}

const VERDICT_ORDER: readonly ImportVerdict[] = ['agree', 'partial', 'disagree', 'author_call']

/**
 * The lead reviewer's run under the preview (Max bffceaae): 「主审分析中 · 已判断 12 / 26 条」 with 停下, an ink bar, and
 * the four counts as they come; then what became of it.
 */
function AnalysisLine({ progress, tokens, onStop, onOpen, t }: {
  readonly progress: ImportAnalysisProgress
  readonly tokens: TokenUse | undefined
  readonly onStop: () => void
  readonly onOpen: () => void
  readonly t: T
}): ReactNode {
  const [why, setWhy] = useState(false)
  if (progress.status === 'failed') {
    return (
      <div className={css.analysis}>
        <p className={css.runLine}>
          <span className={css.red}>{t('analysis.failed')}</span>
          {progress.error !== undefined && (
            <button type="button" className={css.textButton} aria-expanded={why} onClick={() => { setWhy(value => !value) }}>{t('split.why')}</button>
          )}
        </p>
        {why && progress.error !== undefined && <pre className={css.errorText}>{progress.error}</pre>}
      </div>
    )
  }
  if (progress.status === 'cancelled') {
    return <div className={css.analysis}><p className={css.runLine}><span className={css.grey}>{t('analysis.cancelled')}</span></p></div>
  }
  const done = progress.status !== 'running'
  const share = progress.comments === 0 ? 0 : Math.min(1, progress.ruled / progress.comments)
  return (
    <div className={css.analysis}>
      <p className={css.runLine}>
        <span className={css.analysisTitle}>
          {done ? t('analysis.done', { ruled: progress.ruled, total: progress.comments })
            : t('analysis.running', { ruled: progress.ruled, total: progress.comments })}
        </span>
        {tokens !== undefined && <span><TokenCount use={tokens} t={t} /></span>}
        <span className={page.spacer} />
        {done
          ? <button type="button" className={css.textButton} onClick={onOpen}>{t('analysis.open')}</button>
          : <button type="button" className={css.textButton} onClick={onStop}>{t('split.stop')}</button>}
      </p>
      {/* PaperStation (#底座:#18, Max 6e4e9411): the chair's figure-pages line until its first ruling, same style as a review's. */}
      <PagePicturesLine pictures={progress.pagePictures} planning={!done && progress.ruled === 0} t={t} />
      <div className={css.bar} aria-hidden="true"><span style={{ width: `${share * 100}%` }} /></div>
      <p className={css.verdictCounts}>
        {VERDICT_ORDER.map(verdict => (
          <span key={verdict} className={css[`verdict_${verdict}`]}>{t(`verdict.${verdict}`)} · {progress.verdicts[verdict]}</span>
        ))}
      </p>
    </div>
  )
}
