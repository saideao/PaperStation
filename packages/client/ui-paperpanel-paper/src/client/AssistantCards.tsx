/**
 * The two cards the paper assistant proposes (layout-plan.html 2 and 5): an edit card (title, two key-value rows,
 * the red/green changes, 采用 / 不要) and a review card (scope, kind, notes, model; 开始审稿 / 调整设置 / 不用了).
 * Accepting an edit card puts its changes in the paper's unsaved draft (#底座:#41, Max accept-save-v1); only
 * 「存为第 N+1 版」 in the draft bar makes a version. The card then folds into one line.
 */
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { declineCard, startReviewFromCard, type EditCard, type ReviewCard } from './assistant-bridge.ts'
import {
  acceptDraftCard, declineDraftCard, isRefusal, restoreDraftChange,
  type PaperDraftCard, type PaperDraftChange, type PaperDraftFailure, type PaperDraftState,
} from './paper-draft-bridge.ts'
import { changeDraft, refreshDraft, usePaperDraft } from './paper-draft-store.ts'
import { useDraftGate, useDraftUndo } from './DraftDialogs.tsx'
import { latexPlace, placeLabel } from './draft-place.ts'
import css from './AssistantCards.module.css'

/**
 * Where each card stands, by card id, shared by every place a card is drawn (the conversation row and the panel's
 * dock above the composer), so saving in one shows in the other.
 */
export const cardStates = createSnapshotStore<ReadonlyMap<string, unknown>>(new Map())

function useCardState<T>(cardId: string, initial: T): [T, (next: T) => void] {
  const all = useSyncExternalStore(listener => cardStates.subscribe(listener), () => cardStates.getSnapshot())
  const value = (all.has(cardId) ? all.get(cardId) : initial) as T
  const set = (next: T): void => {
    const map = new Map(cardStates.getSnapshot())
    map.set(cardId, next)
    cardStates.set(map)
  }
  return [value, set]
}

/** Props of an edit card. */
export interface EditCardViewProps extends PropsLocale<'paperpanelPaper'> {
  readonly card: EditCard
  /** The paper the card edits; its draft says where the card stands. */
  readonly folder: string | undefined
  /** The comment the card answers, when it answers one (shown after the location). */
  readonly issueTitle?: string | undefined
  /** LaTeX source shows in a monospaced face; Word paragraphs in the body face. */
  readonly source: 'latex' | 'docx'
  /** 去阅读里看: show the saved version. */
  readonly onShowVersion?: ((revisionId: string) => void) | undefined
  /** × on an answered card's one-line result. */
  readonly onDismiss?: (() => void) | undefined
  /** 「让助手按现在的稿子重写」: ask the assistant for the card again on the current draft. */
  readonly onRewrite?: ((card: EditCard) => void) | undefined
  /** A grey line on top (一键修改: 「3 处里有 1 处没对上原文，助手在重写，会另出一张卡」). */
  readonly notice?: string | undefined
}

/** One change as a card shows it: the draft's row once the draft holds the card, else the card's own edit. */
interface CardRow {
  readonly key: string
  readonly id?: string
  readonly before: string
  readonly after: string
  readonly state: PaperDraftChange['state'] | 'proposed'
}

const rowsOf = (card: EditCard, held: PaperDraftCard | undefined): readonly CardRow[] => held !== undefined
  ? held.changes.map(change => ({ key: change.id, id: change.id, before: change.before, after: change.after, state: change.state }))
  : card.edits.map((edit, index) => ({ key: `${edit.file}:${edit.start}:${index}`, before: edit.before, after: edit.after, state: 'proposed' }))

/**
 * Render one edit card from where the paper's draft says it stands (Max accept-save-v1 2): waiting with 采用 / 不要;
 * accepted, one line with 撤销 that opens to each change; saved into a version; declined; or no longer fitting.
 * @param props - the card and the page's callbacks.
 * @returns the card.
 */
export function EditCardView(props: EditCardViewProps): ReactNode {
  const { card, folder, issueTitle, source, onShowVersion, onDismiss, onRewrite, notice, t } = props
  const draft = usePaperDraft(folder)
  const held = draft?.cards.find(entry => entry.cardId === card.cardId)
  const [busy, setBusy] = useState(false)
  // The draft belongs to another version, or its files cannot be read: the card reads only (Max 18eeb37c).
  const locked = draft?.blocked !== undefined
  const [failed, setFailed] = useState<string>()
  const [open, setOpen] = useState(false)
  const { undo, dialog } = useDraftUndo(folder, { t })
  const rows = rowsOf(card, held)
  const act = (change: (folder: string) => Promise<PaperDraftState | PaperDraftFailure | undefined>): void => {
    if (folder === undefined) return
    setBusy(true)
    setFailed(undefined)
    void change(folder).then((answer) => {
      if (isRefusal(answer) && answer.reason !== 'needs_confirmation') {
        setFailed(answer.detail ?? answer.reason)
        void refreshDraft(folder)
      }
    }, (error: unknown) => {
      setFailed(error instanceof Error ? error.message : String(error))
    }).finally(() => { setBusy(false) })
  }
  const accept = (): void => { act(paper => changeDraft(paper, identity => acceptDraftCard(paper, identity, card.cardId))) }
  const decline = (): void => { act(paper => changeDraft(paper, identity => declineDraftCard(paper, identity, card.cardId))) }
  const undoIds = (ids: readonly string[]): void => { act(() => undo(ids)) }
  const restore = (id: string): void => { act(paper => changeDraft(paper, identity => restoreDraftChange(paper, identity, id))) }
  if (held?.state === 'saved' && held.saved !== undefined) {
    const { saved } = held
    return (
      <div className={clsx(css.card, css.folded)} data-pp-card="edit-saved">
        <CheckIcon />
        <span className={css.grow}>
          {t('assistant.card.savedIn', { n: saved.version })}
          {saved.count < saved.total && <small className={css.small}>{t('assistant.card.savedPart', { count: saved.count, total: saved.total })}</small>}
        </span>
        {onShowVersion !== undefined && (
          <button type="button" className={css.link} onClick={() => { onShowVersion(saved.revisionId) }}>{t('assistant.card.showVersion')}</button>
        )}
        <Dismiss onDismiss={onDismiss} />
      </div>
    )
  }
  if (held?.state === 'declined') {
    return (
      <div className={clsx(css.card, css.folded, css.muted)} data-pp-card="edit-declined">
        <span>{t('assistant.card.declined')}</span><Dismiss onDismiss={onDismiss} />
      </div>
    )
  }
  const active = rows.filter(row => row.state === 'active')
  if (active.length > 0) {
    const undone = rows.filter(row => row.state === 'undone').length
    const ids = active.flatMap(row => row.id === undefined ? [] : [row.id])
    if (!open) {
      return (
        <div className={clsx(css.card, css.folded)} data-pp-card="edit-accepted">
          <span className={css.dot} />
          <span className={css.grow}>
            {t('assistant.card.accepted')}<small className={css.small}>{countLabel(active.length, t)}</small>
          </span>
          <button type="button" className={css.link} disabled={busy || locked} onClick={() => { undoIds(ids) }}>{t('assistant.card.undo')}</button>
          <button type="button" className={css.chevron} aria-expanded={false} aria-label={t('assistant.card.expand')} onClick={() => { setOpen(true) }}>
            <ChevronIcon up={false} />
          </button>
          {dialog}
        </div>
      )
    }
    return (
      <div className={clsx(css.card, css.opened)} data-pp-card="edit-accepted-open">
        <div className={css.openHead}>
          <span className={css.dot} />
          <span className={css.grow}>
            {undone > 0 ? t('assistant.card.acceptedSome', { n: active.length, m: undone }) : t('assistant.card.accepted')}
          </span>
          <button type="button" className={css.link} disabled={busy || locked} onClick={() => { undoIds(ids) }}>{t('assistant.card.undoAll')}</button>
          <button type="button" className={css.chevron} aria-expanded aria-label={t('assistant.card.collapse')} onClick={() => { setOpen(false) }}>
            <ChevronIcon up />
          </button>
        </div>
        {rows.map(row => (
          <div key={row.key} className={clsx(css.openRow, row.state === 'undone' && css.undone)}>
            <Change row={row} source={source} />
            {row.id !== undefined && row.state === 'active' && (
              <button type="button" className={css.link} disabled={busy || locked} onClick={() => { undoIds([row.id ?? '']) }}>{t('assistant.card.undo')}</button>
            )}
            {row.id !== undefined && row.state === 'undone' && (
              <button type="button" className={css.link} disabled={busy || locked} onClick={() => { restore(row.id ?? '') }}>{t('assistant.card.restore')}</button>
            )}
          </div>
        ))}
        {failed !== undefined && <div className={css.reason}>{t('assistant.card.changeFailed')}</div>}
        {dialog}
      </div>
    )
  }
  const conflicts = rows.filter(row => row.state === 'conflict')
  const allConflict = conflicts.length > 0 && conflicts.length === rows.length
  const files = new Set(card.edits.map(edit => edit.file))
  const location = editCardPlace(card, held, source, t)
  const rewrite = (): void => {
    decline()
    onRewrite?.(card)
  }
  return (
    <div className={css.card} data-pp-card={conflicts.length > 0 ? 'edit-conflict' : 'edit'}>
      {conflicts.length > 0 && <div className={css.warnLine}><WarnIcon /><span>{conflictLine(draft, held, t)}</span></div>}
      {notice !== undefined && <div className={css.notice}>{notice}</div>}
      <div className={css.title}><EditIcon />{card.note}</div>
      <dl className={css.rows}>
        {(location !== undefined || issueTitle !== undefined) && <>
          <dt>{t('assistant.card.where')}</dt>
          <dd>{location === undefined ? issueTitle : issueTitle === undefined ? location : `${location} · ${issueTitle}`}</dd>
        </>}
        <dt>{t('assistant.card.changes')}</dt>
        <dd>{files.size > 1 ? t('assistant.card.countFiles', { n: rows.length, files: files.size }) : countLabel(rows.length, t, false)}</dd>
      </dl>
      {!allConflict && (
        <div className={clsx(css.changes, source === 'latex' && css.code)}>
          {rows.map(row => <Change key={row.key} row={row} source={source} />)}
        </div>
      )}
      {/* A refusal that turned the card into a conflict is said by the amber line on top; anything else here. */}
      {failed !== undefined && conflicts.length === 0 && (
        <Tooltip label={failed} side="top" openOnClick portal disabled={failed === ''}>
          <div className={css.reason} tabIndex={0}>{t('assistant.card.acceptFailed')}</div>
        </Tooltip>
      )}
      <div className={css.buttons}>
        {allConflict ? (
          <button type="button" className={css.primary} disabled={busy || locked || folder === undefined} onClick={rewrite}>{t('assistant.card.rewriteCurrent')}</button>
        ) : (
          <button type="button" className={css.primary} disabled={busy || locked || folder === undefined} onClick={accept}>{t('assistant.card.accept')}</button>
        )}
        <button type="button" className={css.plain} disabled={busy || locked || folder === undefined} onClick={decline}>{t('assistant.card.reject')}</button>
      </div>
    </div>
  )
}

function editCardPlace(
  card: EditCard, held: PaperDraftCard | undefined, source: EditCardViewProps['source'], t: EditCardViewProps['t'],
): string | undefined {
  const places = held?.changes.flatMap(change =>
    change.target.kind === 'word' && change.wordLocation === undefined ? [] : [placeLabel(change, t)]) ?? []
  if (places.length > 0) return [...new Set(places)].join('; ')
  const location = card.location.trim()
  if (location === '') return undefined
  if (source === 'latex') {
    const place = latexPlace(location)
    return place === undefined ? location : t('draft.list.lines', { path: place.file, line: place.line })
  }
  // Old Word cards could carry a document ordinal, filename or page label in place of a section.
  const section = location.split(' · ')[0]?.trim()
  return !section || /^(?:\d+$|Word$|[^\n]*\.docx(?:$|、)|第\s*\d+\s*(?:页|段)|(?:page|para(?:graph)?)\.?\s*\d)/iu.test(section)
    ? undefined : section
}

/** 「N 处」 with the singular in English. */
function countLabel(n: number, t: PropsLocale<'paperpanelPaper'>['t'], dot = true): string {
  if (dot) return n === 1 ? t('assistant.card.acceptedCountOne') : t('assistant.card.acceptedCount', { n })
  return n === 1 ? t('assistant.card.countOne') : t('assistant.card.count', { n })
}

/**
 * 「这里已经有一处没存的改动（第 2 段，你在源码里改的），这张卡对不上了。」: name the unsaved change in the card's way
 * when one is found on the same spot.
 */
function conflictLine(draft: PaperDraftState | undefined, held: PaperDraftCard | undefined, t: PropsLocale<'paperpanelPaper'>['t']): string {
  const spots = held?.changes.filter(change => change.state === 'conflict') ?? []
  const other = draft?.changes.find(change => change.state === 'active' && change.cardId !== held?.cardId
    && spots.some(spot => sameTarget(spot, change) && spot.start <= change.end && change.start <= spot.end))
  if (other === undefined) return t('assistant.card.conflict')
  const who = other.origin === 'manual' ? t('assistant.card.byYou') : t('assistant.card.byAssistant')
  return t('assistant.card.conflictAt', { where: placeLabel(other, t), who })
}

const sameTarget = (a: PaperDraftChange, b: PaperDraftChange): boolean => a.target.kind === 'latex'
  ? b.target.kind === 'latex' && a.target.path === b.target.path
  : b.target.kind === 'word' && a.target.paragraphId === b.target.paragraphId

/** One replacement, red removed and green added, wrapping (never scrolling sideways); a conflicting one in amber. */
function Change({ row, source }: { readonly row: CardRow; readonly source: 'latex' | 'docx' }): ReactNode {
  return (
    <div className={clsx(css.change, source === 'latex' && css.code, row.state === 'conflict' && css.conflictChange)}>
      {row.before !== '' && <del className={css.removed}>{row.before}</del>}
      {row.after !== '' && <ins className={css.added}>{row.after}</ins>}
    </div>
  )
}

/** Labels of the review kinds a card can name. */
const DOC_TYPE_KEYS = {
  auto: 'assistant.review.type.auto',
  journal_paper: 'assistant.review.type.journal_paper',
  thesis: 'assistant.review.type.thesis',
  proposal: 'assistant.review.type.proposal',
  opening_report: 'assistant.review.type.opening_report',
} as const

/** Props of a review card. */
export interface ReviewCardViewProps extends PropsLocale<'paperpanelPaper'> {
  readonly card: ReviewCard
  /** The paper: with unsaved draft changes, starting asks which version to review (#41). */
  readonly folder?: string | undefined
  /** The model the review would use, as provider and id; the label shows the id. */
  readonly model: { readonly provider: string; readonly id: string; readonly label?: string } | undefined
  /** 调整设置: the start-review dialog (layout-plan.html 4). */
  readonly onAdjust?: ((card: ReviewCard) => void) | undefined
  /** The review started. */
  readonly onStarted?: ((runId: string) => void) | undefined
  /** × on an answered card's one-line result. */
  readonly onDismiss?: (() => void) | undefined
}

type ReviewState = { readonly phase: 'open' | 'starting' | 'declined' } | { readonly phase: 'started' } | { readonly phase: 'failed'; readonly reason: string }

/**
 * Render one review card and carry out the author's answer.
 * @param props - the card, the model, and the page's callbacks.
 * @returns the card.
 */
export function ReviewCardView(props: ReviewCardViewProps): ReactNode {
  const { card, folder, model, onAdjust, onStarted, onDismiss, t } = props
  const [state, setState] = useCardState<ReviewState>(card.cardId, { phase: 'open' })
  const gate = useDraftGate(folder, { t })
  const start = (): void => {
    if (model === undefined) return
    setState({ phase: 'starting' })
    void gate.run(choice => startReviewFromCard(card.cardId, model.provider, model.id, choice)).then((started) => {
      if (started === undefined) { setState({ phase: 'open' }); return }
      setState({ phase: 'started' })
      onStarted?.(started.runId)
    }, (error: unknown) => {
      setState({ phase: 'failed', reason: error instanceof Error ? error.message : String(error) })
    })
  }
  const decline = (): void => {
    setState({ phase: 'declined' })
    void declineCard(card.cardId).catch((error: unknown) => { console.warn('[paper] declining a card failed', error) })
  }
  if (state.phase === 'started') {
    return (
      <div className={clsx(css.card, css.folded)} data-pp-card="review-started">
        <CheckIcon /><span>{t('assistant.review.started')}</span><Dismiss onDismiss={onDismiss} />
      </div>
    )
  }
  if (state.phase === 'declined') {
    return (
      <div className={clsx(css.card, css.folded, css.muted)} data-pp-card="review-declined">
        <span>{t('assistant.card.declined')}</span><Dismiss onDismiss={onDismiss} />
      </div>
    )
  }
  return (
    <div className={css.card} data-pp-card="review">
      <div className={css.title}>{t('assistant.review.title')}</div>
      <dl className={css.rows}>
        <dt>{t('assistant.review.scope')}</dt>
        <dd>{card.scopeLabel}</dd>
        <dt>{t('assistant.review.kind')}</dt>
        <dd>{t(DOC_TYPE_KEYS[card.docType])}</dd>
        {card.notes !== undefined && card.notes.trim() !== '' && (<><dt>{t('assistant.review.notes')}</dt><dd>{card.notes}</dd></>)}
        <dt>{t('assistant.review.model')}</dt>
        <dd>{model?.label ?? model?.id ?? t('assistant.review.noModel')}</dd>
      </dl>
      <ReviewUnsavedLine folder={folder} t={t} />
      {state.phase === 'failed' && <div className={css.reason}>{state.reason}</div>}
      <div className={css.buttons}>
        <button type="button" className={css.primary} disabled={state.phase === 'starting' || model === undefined} onClick={start}>
          {t('assistant.review.start')}
        </button>
        {onAdjust !== undefined && (
          <button type="button" className={css.secondary} disabled={state.phase === 'starting'} onClick={() => { onAdjust(card) }}>{t('assistant.review.adjust')}</button>
        )}
        <button type="button" className={css.plain} disabled={state.phase === 'starting'} onClick={decline}>{t('assistant.card.decline')}</button>
      </div>
      {gate.dialog}
    </div>
  )
}

/**
 * The line both sidebar review cards carry while adopted changes are not saved as a version (#底座:#117, todo 17h):
 * 「有 N 处未存改动，复审只看已存的第 V 版。」 A reminder only; starting still asks whether to save first. Nothing while the
 * draft belongs to another version (the sidebar is blocked then).
 */
export function ReviewUnsavedLine({ folder, t }: PropsLocale<'paperpanelPaper'> & { readonly folder: string | undefined }): ReactNode {
  const draft = usePaperDraft(folder)
  const n = draft?.changes.filter(change => change.state === 'active').length ?? 0
  if (draft === undefined || draft.blocked !== undefined || n === 0) return null
  const v = draft.version
  return <div className={css.warnLine} data-pp-review-unsaved>
    {n === 1 ? t('assistant.review.unsavedOne', { v }) : t('assistant.review.unsaved', { n, v })}
  </div>
}

function Dismiss({ onDismiss }: { readonly onDismiss: (() => void) | undefined }): ReactNode {
  if (onDismiss === undefined) return null
  return <button type="button" className={css.dismiss} aria-label="×" onClick={onDismiss}>×</button>
}

/** Whether a card still waits for the author: open, or being saved / started. */
export function cardWaiting(state: unknown): boolean {
  const phase = (state as { phase?: string } | undefined)?.phase ?? 'open'
  return phase === 'open' || phase === 'saving' || phase === 'starting'
}

/** Mark a card's state from outside (dismissed, or no longer held by the service). */
export function setCardState(cardId: string, state: { readonly phase: string }): void {
  const map = new Map(cardStates.getSnapshot())
  map.set(cardId, state)
  cardStates.set(map)
}

const ICON = { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function EditIcon(): ReactNode {
  return <svg {...ICON} aria-hidden="true"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
}

function CheckIcon(): ReactNode {
  return <svg {...ICON} className={css.check} aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
}

function ChevronIcon({ up }: { readonly up: boolean }): ReactNode {
  return <svg {...ICON} aria-hidden="true"><path d={up ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} /></svg>
}

function WarnIcon(): ReactNode {
  return <svg {...ICON} aria-hidden="true"><path d="M12 9v4" /><path d="M12 17h.01" /><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
}
