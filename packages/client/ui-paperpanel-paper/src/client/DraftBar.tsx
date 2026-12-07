/**
 * The draft bar at the bottom of the reading column, under the pages and the source alike (Max accept-save-v1 3):
 * 「第 N 版 · 有 X 处未存改动 ⌃ · 放弃 / 存为第 N+1 版」. Gone when nothing is unsaved. 「有 X 处未存改动」 opens the
 * list above it, in paper order, each change with 撤销; a LaTeX one opens its source lines, a Word one shows before and
 * after in place. Saving checks the compile first; a failed check makes no version and keeps everything; a saved
 * version shows 「已存为第 N 版 · 看改动」 for three seconds.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  discardDraft, discardLegacyDraft, isRefusal, readLegacyDraft, retrySavedPreview, saveDraft,
  type PaperDraftChange, type PaperDraftDiagnostic, type PaperDraftFailure, type PaperDraftState,
} from './paper-draft-bridge.ts'
import {
  changeDraft, draftOf, identityOf, leftRestored, noteRestored, refreshDraft, saveRequestId, showDraft, usePaperDraft,
} from './paper-draft-store.ts'
import { DraftDialog, useDraftUndo } from './DraftDialogs.tsx'
import { placeLabel, placeOf } from './draft-place.ts'
import { Spinner } from './Spinner.tsx'
import { restoreVersion } from './papers-bridge.ts'
import css from './DraftBar.module.css'

/** How long 「已存为第 N 版」 stays before the bar folds away. */
const SAVED_FOR_MS = 3000
/** How often the draft is read while a save runs, for 「正在检查能不能编译…」 → 「正在存…」. */
const SAVING_POLL_MS = 1000
/** How often the draft is read while the saved version's page preview builds. */
const PREVIEW_POLL_MS = 2000

type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'saving' }
  | { readonly kind: 'failed'; readonly failure: PaperDraftFailure; readonly next: number }
  | { readonly kind: 'saved'; readonly version: number; readonly revisionId: string }

/** Props of the draft bar. */
export interface DraftBarProps extends PropsLocale<'paperpanelPaper'> {
  readonly folder: string
  /** The paper's kind (`latex` opens source lines; others show before and after in the list). */
  readonly kind: string
  /** Hand the source pane's typing to the draft before saving or discarding; resolves false when it could not. */
  readonly flush?: (() => Promise<boolean>) | undefined
  /** A version was saved; its compile (LaTeX) has started. */
  readonly onSaved: (revisionId: string, jobId: string | undefined) => void
  /** 看改动: the saved version against the one before. */
  readonly onViewChanges?: ((revisionId: string) => void) | undefined
  /** 「去第 N 行」 and a LaTeX change in the list: open the source at that line. */
  readonly onReveal?: ((file: string, line: number) => void) | undefined
  /** Filled with the bar's save so ⌘S in the source and the leave reminder can use it; resolves true once saved. */
  readonly saveRef?: { current: (() => Promise<boolean>) | undefined } | undefined
  /** Bumped by the reading hint's 看清单: open the list. */
  readonly listSeq?: number | undefined
  /** 回到第 N 版 took the paper back to the version the draft belongs to. */
  readonly onVersionRestored?: (() => void) | undefined
}

/**
 * The draft bar.
 * @param props - the paper and the page's callbacks.
 * @returns the bar, or nothing when the draft is empty.
 */
export function DraftBar(props: DraftBarProps): ReactNode {
  return (
    <>
      <LegacyDraftStrip folder={props.folder} t={props.t} />
      <DraftBarMain {...props} />
    </>
  )
}

/** A draft on another version can be seen from here and resumed on its own version. */
export function OtherVersionDraftBar({ count, version, onBack, t }: {
  readonly count: number
  readonly version: number
  readonly onBack: () => void
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  return <div className={css.bar} data-pp-draft-bar="other-version">
    <span className={css.text}>{t('draft.blocked.revision', { n: count, v: version })}</span>
    <span className={css.sep} aria-hidden="true">·</span>
    <button type="button" className={css.link} onClick={onBack}>{t('draft.blocked.back', { v: version })}</button>
  </div>
}

/**
 * Unsaved changes an older app left that could not be picked up (Otto 76dfb967, Max 52c64deb): one amber line,
 * 「找到一份旧版本留下的未存改动，没法自动接上 · 看内容」; 看内容 shows the text read only with 复制全部 and 丢弃
 * (asked again before it goes). Nothing is dropped on its own.
 */
function LegacyDraftStrip({ folder, t }: { readonly folder: string } & PropsLocale<'paperpanelPaper'>): ReactNode {
  const legacy = usePaperDraft(folder)?.legacyDraft
  const [files, setFiles] = useState<readonly { readonly path: string; readonly text: string }[] | 'failed'>()
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  if (legacy === undefined) return null
  const view = (): void => {
    setOpen(value => !value)
    if (files !== undefined) return
    void readLegacyDraft(folder, legacy.id).then((value) => {
      setFiles(isRefusal(value) ? 'failed' : value.files)
    }, () => { setFiles('failed') })
  }
  const all = files === undefined || files === 'failed' ? '' : files.map(file => `% ${file.path}\n${file.text}`).join('\n\n')
  const drop = (): void => {
    setConfirming(false)
    void changeDraft(folder, () => discardLegacyDraft(folder, legacy.id), false).then((answer) => {
      if (!isRefusal(answer)) { setOpen(false); setFiles(undefined) }
    })
  }
  return (
    <div className={css.wrap}>
      {open && (
        <div className={css.legacy} role="dialog" aria-label={t('draft.legacy.found')} data-pp-legacy-draft="">
          <div className={css.legacyHead}>
            <span className={css.grow} />
            <button type="button" className={css.link} disabled={all === ''} onClick={() => { void navigator.clipboard.writeText(all) }}>
              {t('draft.legacy.copy')}
            </button>
            <button type="button" className={css.outline} onClick={() => { setConfirming(true) }}>{t('draft.legacy.discard')}</button>
          </div>
          {files === 'failed' ? <p className={css.listNote}>{t('draft.legacy.readFailed')}</p> : (files ?? []).map(file => (
            <div key={file.path} className={css.legacyFile}>
              <p className={css.legacyPath}>{file.path}</p>
              <pre className={css.legacyText}>{file.text}</pre>
            </div>
          ))}
        </div>
      )}
      <div className={css.bar} data-pp-draft-bar="legacy">
        <span className={css.failed}>{t('draft.legacy.found')}</span>
        <span className={css.sep} aria-hidden="true">·</span>
        <button type="button" className={css.link} aria-expanded={open} onClick={view}>
          {open ? t('draft.legacy.close') : t('draft.legacy.view')}
        </button>
      </div>
      {confirming && (
        <DraftDialog title={t('draft.legacy.discardTitle')} warning={t('draft.legacy.discardBody')}
          onCancel={() => { setConfirming(false) }}
          actions={[
            { label: t('draft.cancel'), kind: 'cancel', onClick: () => { setConfirming(false) } },
            { label: t('draft.legacy.discard'), kind: 'danger', onClick: drop },
          ]} />
      )}
    </div>
  )
}

function DraftBarMain(props: DraftBarProps): ReactNode {
  const { folder, kind, flush, onSaved, onViewChanges, onReveal, saveRef, listSeq = 0, onVersionRestored, t } = props
  const draft = usePaperDraft(folder)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [listOpen, setListOpen] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const { undo, dialog } = useDraftUndo(folder, { t })
  const root = useRef<HTMLDivElement>(null)
  const savingNow = useRef(false)
  // 「上次没存，已经找回来了」 shows for the draft as it was found (Max f3b01b43): a change, a save or leaving the paper
  // ends it for this run of the app.
  const restoredSeq = draft?.restored === true ? noteRestored(folder, draft.draftSeq) : undefined
  const showRestored = restoredSeq !== undefined && restoredSeq === draft?.draftSeq
  useEffect(() => () => { leftRestored(folder) }, [folder])
  // 「看原因」 explains the whole 「读不出来」 bar: its pinned bubble is placed against the bar (Max c760af14), as in the sidebar.
  const sourceBar = useRef<HTMLDivElement>(null)

  useEffect(() => { if (listSeq > 0) setListOpen(true) }, [listSeq])
  // 「已存为第 N 版」 folds away after three seconds.
  useEffect(() => {
    if (phase.kind !== 'saved') return
    const timer = window.setTimeout(() => { setPhase({ kind: 'idle' }) }, SAVED_FOR_MS)
    return () => { window.clearTimeout(timer) }
  }, [phase])
  // While saving, read the draft now and then for the core's own phase (checking the compile, then writing).
  useEffect(() => {
    if (phase.kind !== 'saving') return
    const timer = window.setInterval(() => { void refreshDraft(folder) }, SAVING_POLL_MS)
    return () => { window.clearInterval(timer) }
  }, [phase, folder])
  // The list closes on a click elsewhere and on Esc.
  useEffect(() => {
    if (!listOpen) return
    const onDown = (event: MouseEvent): void => {
      if (root.current !== null && !root.current.contains(event.target as Node)) setListOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') setListOpen(false) }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [listOpen])
  const active = draft?.changes.filter(change => change.state === 'active') ?? []
  useEffect(() => { if (active.length === 0) setListOpen(false) }, [active.length])
  // The saved version's page preview (Max 43693b47): read again while it builds; once it is ready, 「已存为第 N 版」
  // shows its three seconds; a failure stays until closed (× hides that attempt only).
  const preview = draft?.savedPreview
  const previewStatus = preview?.status
  const building = previewStatus === 'queued' || previewStatus === 'running'
  const [closedJob, setClosedJob] = useState<string>()
  const [details, setDetails] = useState(false)
  const [copied, setCopied] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const wasBuilding = useRef(false)
  useEffect(() => {
    if (!building) return
    const timer = window.setInterval(() => { void refreshDraft(folder) }, PREVIEW_POLL_MS)
    return () => { window.clearInterval(timer) }
  }, [building, folder])
  useEffect(() => {
    if (building) { wasBuilding.current = true; return }
    if (wasBuilding.current && previewStatus === 'ready' && preview !== undefined) {
      setPhase({ kind: 'saved', version: preview.version, revisionId: preview.revisionId })
    }
    wasBuilding.current = false
  }, [building, previewStatus, preview])
  const retryPreview = async (): Promise<void> => {
    if (preview === undefined) return
    setRetrying(true)
    setDetails(false)
    try {
      const answer = await retrySavedPreview(folder, preview.revisionId, preview.jobId)
      if (isRefusal(answer)) void refreshDraft(folder)
      else showDraft(folder, answer)
    } catch (error: unknown) {
      console.warn('[paper] retrying the preview failed', folder, error)
    } finally {
      setRetrying(false)
    }
  }

  const save = async (): Promise<boolean> => {
    // One save per press: ⌘S or a second click while the source hands its typing over does not save again.
    if (savingNow.current) return false
    savingNow.current = true
    try {
      return await saveOnce()
    } finally {
      savingNow.current = false
    }
  }
  const saveOnce = async (): Promise<boolean> => {
    setPhase({ kind: 'saving' })
    if (flush !== undefined && !await flush()) { setPhase({ kind: 'idle' }); return false }
    const current = draftOf(folder) ?? await refreshDraft(folder)
    if (current === undefined || !current.canSave) { setPhase({ kind: 'idle' }); return current?.count === 0 }
    setListOpen(false)
    try {
      const result = await saveDraft(folder, identityOf(current), saveRequestId())
      if (isRefusal(result)) {
        setPhase({ kind: 'failed', failure: result, next: current.nextVersion })
        void refreshDraft(folder)
        return false
      }
      showDraft(folder, result.draft)
      setPhase({ kind: 'saved', version: result.version, revisionId: result.revisionId })
      onSaved(result.revisionId, result.jobId)
      return true
    } catch (error: unknown) {
      console.warn('[paper] saving the draft failed', folder, error)
      setPhase({ kind: 'failed', failure: { status: 'refused', reason: 'write_failed' }, next: current.nextVersion })
      return false
    }
  }
  if (saveRef !== undefined) saveRef.current = save
  // Gone from the screen, the bar no longer saves for anyone (the reminders then save on their own).
  useEffect(() => () => { if (saveRef !== undefined) saveRef.current = undefined }, [saveRef])

  const discard = async (): Promise<void> => {
    setDiscarding(false)
    if (flush !== undefined) await flush()
    const answer = await changeDraft(folder, identity => discardDraft(folder, identity), false)
    if (!isRefusal(answer)) setPhase({ kind: 'idle' })
  }

  if (draft === undefined) return null
  const idle = active.length === 0 && phase.kind !== 'failed' && phase.kind !== 'saving'
  if (idle && preview !== undefined && building) {
    return (
      <div className={css.bar} data-pp-draft-bar="preview-building" role="status">
        <CheckIcon />
        <span className={css.text}>{t('draft.bar.saved', { n: preview.version })}</span>
        <span className={css.sep} aria-hidden="true">·</span>
        <span className={css.previewNote}><Spinner />{t('draft.bar.previewRunning')}</span>
      </div>
    )
  }
  if (idle && preview?.status === 'failed' && closedJob !== preview.jobId) {
    const { failure } = preview
    return (
      <div className={css.wrap}>
        {details && (
          <div className={css.details} role="dialog" aria-label={t('draft.bar.previewDetails')} data-pp-preview-details="">
            <p className={css.detailsText}>{failure.message}</p>
            {/* The internal code is for whoever helps, not for the author: it goes with 复制详情 only (Cindy 761260e8). */}
            <div className={css.detailsFoot}>
              <button type="button" className={css.link} onClick={() => {
                const text = [t('draft.bar.previewFailed', { message: failure.message }), t('draft.bar.previewCode', { code: failure.code })]
                void navigator.clipboard.writeText(text.join('\n')).then(() => { setCopied(true) }, () => undefined)
              }}>
                {copied ? t('draft.bar.previewCopied') : t('draft.bar.previewCopy')}
              </button>
            </div>
          </div>
        )}
        <div className={css.bar} data-pp-draft-bar="preview-failed" role="alert">
          <CheckIcon />
          <span className={css.version}>{t('draft.bar.saved', { n: preview.version })}</span>
          <span className={css.sep} aria-hidden="true">·</span>
          <Tooltip label={t('draft.bar.previewFailed', { message: failure.message })} side="top" onlyWhenClipped>
            <span className={css.text}>{t('draft.bar.previewFailed', { message: failure.message })}</span>
          </Tooltip>
          <span className={css.grow} />
          <button type="button" className={css.link} aria-expanded={details} onClick={() => { setCopied(false); setDetails(value => !value) }}>
            {t('draft.bar.previewDetails')}
          </button>
          {failure.retryable && (
            <button type="button" className={css.outline} disabled={retrying} onClick={() => { void retryPreview() }}>
              {t('draft.bar.previewRetry')}
            </button>
          )}
          <button type="button" className={css.close} aria-label={t('draft.bar.previewClose')}
            onClick={() => { setDetails(false); setClosedJob(preview.jobId) }}>×</button>
        </div>
      </div>
    )
  }
  if (phase.kind === 'saved') {
    return (
      <div className={css.bar} data-pp-draft-bar="saved" role="status">
        <CheckIcon />
        <span className={css.text}>{t('draft.bar.saved', { n: phase.version })}</span>
        {onViewChanges !== undefined && (
          <button type="button" className={css.link} onClick={() => { onViewChanges(phase.revisionId) }}>{t('draft.bar.viewChanges')}</button>
        )}
      </div>
    )
  }
  if (active.length === 0 && phase.kind !== 'failed' && phase.kind !== 'saving') return null
  const saving = phase.kind === 'saving'
  const assistantCount = active.filter(change => change.origin !== 'manual').length
  const manualCount = active.length - assistantCount
  const blocked = draft.blocked
  const backToBase = (): void => {
    void restoreVersion(folder, draft.baseRevisionId).then(() => {
      void refreshDraft(folder)
      onVersionRestored?.()
    }, (error: unknown) => { console.warn('[paper] cannot go back to the draft\'s version', folder, error) })
  }
  return (
    <div ref={root} className={css.wrap}>
      {listOpen && (
        <ChangeList draft={draft} changes={active} kind={kind} t={t} onReveal={onReveal} readOnly={blocked !== undefined}
          onUndo={(id) => { void undo([id]) }} />
      )}
      {blocked?.reason === 'different_revision' ? (
        // The draft belongs to another version (Kai 91393f21, Max 18eeb37c): read only until that version is back.
        <OtherVersionDraftBar t={t} count={active.length} version={blocked.baseVersion} onBack={backToBase} />
      ) : blocked?.reason === 'source_unavailable' ? (
        // The paper's files cannot be read (Max 12b58cfb): the changes stay; only 放弃 is offered.
        <div ref={sourceBar} className={css.bar} data-pp-draft-bar="source-unavailable">
          <span className={css.failed}>{t('draft.blocked.source', { n: active.length })}</span>
          <span className={css.sep} aria-hidden="true">·</span>
          <Tooltip label={t('draft.blocked.whyText')} side="top" openOnClick portal placeAgainst={sourceBar}>
            <button type="button" className={css.link}>{t('draft.blocked.why')}</button>
          </Tooltip>
          <span className={css.grow} />
          <button type="button" className={css.outline} onClick={() => { setDiscarding(true) }}>{t('draft.bar.discard')}</button>
        </div>
      ) : (
        <div className={css.bar} data-pp-draft-bar={phase.kind}>
          {phase.kind === 'failed' ? (
            <FailureLine failure={phase.failure} next={phase.next} t={t} onReveal={onReveal} />
          ) : (
            <>
              <span className={css.version}>{t('draft.bar.version', { n: draft.version })}</span>
              <span className={css.sep} aria-hidden="true">·</span>
              {saving ? (
                <span className={css.text} role="status">
                  {draft.saving === 'writing' || kind !== 'latex' ? t('draft.bar.writing', { n: draft.nextVersion }) : t('draft.bar.checking')}
                </span>
              ) : (
                <button type="button" className={css.count} aria-expanded={listOpen} onClick={() => { setListOpen(value => !value) }}>
                  {active.length === 1 ? t('draft.bar.countOne') : t('draft.bar.count', { n: active.length })}
                  <ChevronIcon up={!listOpen} />
                </button>
              )}
              {!saving && showRestored && <span className={css.restored}>{t('draft.bar.restored')}</span>}
            </>
          )}
          <span className={css.grow} />
          <button type="button" className={css.outline} disabled={saving} onClick={() => { setDiscarding(true) }}>{t('draft.bar.discard')}</button>
          <button type="button" className={css.primary} disabled={saving || !draft.canSave} onClick={() => { void save() }}>
            {phase.kind === 'failed' ? t('draft.bar.retry') : t('draft.bar.save', { n: draft.nextVersion })}
          </button>
        </div>
      )}
      {discarding && (
        <DraftDialog
          title={t('draft.discard.title', { n: active.length })}
          body={assistantCount > 0 ? t('draft.discard.body', { m: assistantCount }) : undefined}
          warning={manualCount > 0 ? t('draft.discard.manual', { k: manualCount }) : undefined}
          onCancel={() => { setDiscarding(false) }}
          actions={[
            { label: t('draft.cancel'), kind: 'cancel', onClick: () => { setDiscarding(false) } },
            { label: t('draft.discard.confirm'), kind: manualCount > 0 ? 'danger' : 'primary', onClick: () => { void discard() } },
          ]}
        />
      )}
      {dialog}
    </div>
  )
}

/** Why a save made no version, and what to do: LaTeX that does not compile names its line and offers 去第 N 行. */
function FailureLine({ failure, next, onReveal, t }: {
  readonly failure: PaperDraftFailure
  readonly next: number
  readonly onReveal: ((file: string, line: number) => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  if (failure.reason === 'compile_failed') {
    const first = failure.diagnostics?.find((problem): problem is PaperDraftDiagnostic & { file: string; line: number } =>
      problem.file !== undefined && problem.line !== undefined)
    const text = first === undefined
      ? t('draft.bar.failedCompileBare', { n: next })
      : t('draft.bar.failedCompile', { n: next, file: first.file, line: first.line, message: first.message })
    return (
      <>
        <Tooltip label={withDetail(text, failure.detail)} side="top" onlyWhenClipped>
          <span className={css.failed} role="alert">{text}</span>
        </Tooltip>
        {first !== undefined && onReveal !== undefined && (
          <button type="button" className={css.link} onClick={() => { onReveal(first.file, first.line) }}>
            {t('draft.bar.goLine', { n: first.line })}
          </button>
        )}
      </>
    )
  }
  const text = t('draft.bar.failed', { n: next, reason: t(reasonKey(failure.reason)) })
  return (
    <Tooltip label={withDetail(text, failure.detail)} side="top" onlyWhenClipped>
      <span className={css.failed} role="alert">{text}</span>
    </Tooltip>
  )
}

/** The clipped failure line's full text, followed by the Host's original detail when it sent one. */
const withDetail = (text: string, detail: string | undefined): string =>
  detail === undefined || detail === '' ? text : `${text} · ${detail}`

function reasonKey(reason: PaperDraftFailure['reason']) {
  switch (reason) {
    case 'timeout': return 'draft.bar.reason.timeout' as const
    case 'sandbox_unavailable':
    case 'tools_missing': return 'draft.bar.reason.tools' as const
    case 'render_busy': return 'draft.bar.reason.busy' as const
    case 'stale_draft': return 'draft.bar.reason.stale' as const
    default: return 'draft.bar.reason.other' as const
  }
}

/** The list above the bar: every unsaved change in paper order, each with 撤销. */
function ChangeList({ draft, changes, kind, onReveal, onUndo, readOnly = false, t }: {
  readonly draft: PaperDraftState
  readonly changes: readonly PaperDraftChange[]
  readonly kind: string
  readonly onReveal: ((file: string, line: number) => void) | undefined
  readonly onUndo: (changeId: string) => void
  /** The draft cannot be changed now (another version, files unreadable): no 撤销. */
  readonly readOnly?: boolean
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [opened, setOpened] = useState<string>()
  const ordered = [...changes].sort(paperOrder)
  return (
    <div className={css.list} role="dialog" aria-label={t('draft.list.title', { n: changes.length })} data-pp-draft-list="">
      <div className={css.listHead}>
        <span className={css.listTitle}>{t('draft.list.title', { n: changes.length })}</span>
        <span className={css.listOrder}>{t('draft.list.order')}</span>
      </div>
      <p className={css.listNote}>{t('draft.list.note', { v: draft.version, next: draft.nextVersion })}</p>
      <ul className={css.items}>
        {ordered.map((change) => {
          const place = placeOf(change)
          const show = (): void => {
            if (kind === 'latex' && place !== undefined && onReveal !== undefined) onReveal(place.file, place.line)
            else setOpened(value => (value === change.id ? undefined : change.id))
          }
          return (
            <li key={change.id} className={css.item}>
              <button type="button" className={css.itemMain} onClick={show} aria-expanded={kind === 'latex' ? undefined : opened === change.id}>
                <span className={css.tag}>
                  {change.origin === 'manual' ? t('draft.list.manual') : change.origin === 'native_agent' ? t('draft.list.agent') : t('draft.list.assistant')}
                </span>
                <span className={css.itemText}>
                  <span className={css.itemWhat}>
                    <span className={css.itemBefore}>{changed(change.before, change.after)[0]}</span>
                    <span className={css.arrow} aria-hidden="true">→</span>
                    <span className={css.itemAfter}>{changed(change.before, change.after)[1]}</span>
                  </span>
                  <span className={css.itemWhere}>{placeLabel(change, t)}</span>
                </span>
              </button>
              {!readOnly && <button type="button" className={css.link} onClick={() => { onUndo(change.id) }}>{t('draft.list.undo')}</button>}
              {opened === change.id && (
                <div className={css.itemDiff}>
                  {change.before !== '' && <del className={css.removed}>{change.before}</del>}
                  {change.after !== '' && <ins className={css.added}>{change.after}</ins>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function paperOrder(a: PaperDraftChange, b: PaperDraftChange): number {
  const at = a.target.kind === 'latex' ? a.target.path : a.target.paragraphId
  const bt = b.target.kind === 'latex' ? b.target.path : b.target.paragraphId
  return at === bt ? a.start - b.start : at < bt ? -1 : 1
}

/**
 * The two sides of a change from where they differ: a long shared start (whole words) becomes 「…」, so a short edit
 * at the end of a sentence still shows in a one-line row.
 */
export function changed(before: string, after: string): readonly [string, string] {
  const b = flat(before), a = flat(after)
  let at = 0
  while (at < b.length && at < a.length && b[at] === a[at]) at += 1
  const cut = b.lastIndexOf(' ', at)
  if (cut < 16 || b === '∅' || a === '∅') return [b, a]
  return [`…${b.slice(cut + 1)}`, `…${a.slice(cut + 1)}`]
}

/** One line of a change's text (an empty side reads as ∅: a pure insertion or deletion). */
const flat = (text: string): string => {
  const line = text.replace(/\s+/gu, ' ').trim()
  return line === '' ? '∅' : line
}

const ICON = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function ChevronIcon({ up }: { readonly up: boolean }): ReactNode {
  return <svg {...ICON} width={12} height={12} aria-hidden="true"><path d={up ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} /></svg>
}

function CheckIcon(): ReactNode {
  return <svg {...ICON} className={css.check} aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
}
