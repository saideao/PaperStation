/**
 * The draft's questions (Max accept-save-v1 3 and 4): one small dialog over the page with a line, an optional red
 * line, and up to three buttons, the main one last. Undoing a change other changes were made on top of asks first
 * (默认一起撤销); discarding and the review / leave reminders use the same dialog with their own words.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  draftGate, isRefusal, undoDraftChanges,
  type PaperDraftChange, type PaperDraftFailure, type PaperDraftState, type ReviewSavedDraftChoice,
} from './paper-draft-bridge.ts'
import { changeDraft, draftOf, refreshDraft, saveDraftNow } from './paper-draft-store.ts'
import { placeLabel } from './draft-place.ts'
import css from './DraftDialogs.module.css'

/** One button of a draft dialog. */
export interface DraftDialogAction {
  readonly label: string
  readonly kind: 'cancel' | 'secondary' | 'primary' | 'danger'
  readonly onClick: () => void
}

/** Props of a draft dialog. */
export interface DraftDialogProps {
  readonly title: string
  readonly body?: string | undefined
  /** A red line under the body (放弃 with the author's own source edits: they cannot be recovered). */
  readonly warning?: string | undefined
  readonly actions: readonly DraftDialogAction[]
  /** Esc and a click on the mask: the dialog's cancel. */
  readonly onCancel: () => void
  readonly busy?: boolean | undefined
  /** Over another dialog (the review reminder over 开始审稿): a darker mask, so the two frames do not blur together. */
  readonly stacked?: boolean | undefined
}

/**
 * A draft dialog.
 * @param props - the words and buttons.
 * @returns the dialog over a mask.
 */
export function DraftDialog({ title, body, warning, actions, onCancel, busy, stacked }: DraftDialogProps): ReactNode {
  const id = useId()
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') onCancel() }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [onCancel])
  return (
    <div className={clsx(css.mask, stacked === true && css.stacked)} role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel() }}>
      <div className={css.dialog} role="alertdialog" aria-modal="true" aria-labelledby={`${id}t`} data-pp-draft-dialog="">
        <p className={css.title} id={`${id}t`}>{title}</p>
        {body !== undefined && <p className={css.body}>{body}</p>}
        {warning !== undefined && <p className={css.warning}>{warning}</p>}
        <div className={css.actions}>
          {actions.map(action => (
            <button key={action.label} type="button" disabled={busy === true && action.kind !== 'cancel'} onClick={action.onClick}
              className={clsx(css.button, action.kind === 'primary' && css.primary, action.kind === 'danger' && css.danger,
                action.kind === 'secondary' && css.secondary)}>
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** An undo waiting for the author's answer: the changes asked for and the later ones it would take with it. */
interface PendingUndo {
  readonly changeIds: readonly string[]
  readonly dependentIds: readonly string[]
}

/**
 * Undo changes, asking first when later changes were made on top of them.
 * @param folder - the paper.
 * @returns `undo`, which resolves to the new draft or the refusal, and the dialog to draw while it asks.
 */
export function useDraftUndo(folder: string | undefined, { t }: PropsLocale<'paperpanelPaper'>): {
  readonly undo: (changeIds: readonly string[]) => Promise<PaperDraftState | PaperDraftFailure | undefined>
  readonly dialog: ReactNode
} {
  const [asking, setAsking] = useState<PendingUndo>()
  const run = (changeIds: readonly string[], dependents?: 'also_undo' | 'return_to_pending') => folder === undefined
    ? Promise.resolve(undefined)
    : changeDraft(folder, identity => undoDraftChanges(folder, identity, changeIds, dependents))
  const undo = async (changeIds: readonly string[]): Promise<PaperDraftState | PaperDraftFailure | undefined> => {
    const answer = await run(changeIds)
    if (isRefusal(answer) && answer.reason === 'needs_confirmation' && (answer.dependentIds?.length ?? 0) > 0) {
      setAsking({ changeIds, dependentIds: answer.dependentIds ?? [] })
    }
    return answer
  }
  const answer = (dependents: 'also_undo' | 'return_to_pending'): void => {
    if (asking === undefined) return
    setAsking(undefined)
    void run(asking.changeIds, dependents)
  }
  const later = asking === undefined || folder === undefined ? [] : laterChanges(draftOf(folder), asking.dependentIds)
  const dialog = asking === undefined ? null : (
    <DraftDialog
      title={t('draft.dependents.title', { n: asking.dependentIds.length, where: later.map(change => placeLabel(change, t)).join(t('compare.listSep')) })}
      body={t('draft.dependents.body')}
      onCancel={() => { setAsking(undefined) }}
      actions={[
        { label: t('compare.cancel'), kind: 'cancel', onClick: () => { setAsking(undefined) } },
        { label: t('draft.dependents.onlyThis'), kind: 'secondary', onClick: () => { answer('return_to_pending') } },
        { label: t('draft.dependents.both'), kind: 'primary', onClick: () => { answer('also_undo') } },
      ]}
    />
  )
  return { undo, dialog }
}

function laterChanges(draft: PaperDraftState | undefined, ids: readonly string[]): readonly PaperDraftChange[] {
  return draft?.changes.filter(change => ids.includes(change.id)) ?? []
}

/** A start waiting behind the review reminder: the draft it found and how to go on. */
interface PendingStart {
  readonly draft: PaperDraftState
  readonly go: (choice?: ReviewSavedDraftChoice, savedRevisionId?: string) => void
  readonly cancel: () => void
}

/**
 * The reminder before a review or 魔法对改 starts while the draft has unsaved changes (Max accept-save-v1 4; the Host
 * answers draft_needs_choice): 取消 / 按第 N 版审 / 存为第 N+1 版再审. Saving goes on with the start once saved; a
 * failed save stays in the dialog with everything kept.
 * @param folder - the paper.
 * @param options - the words for a review or for 魔法对改, and how to save (the draft bar's save when it is on screen).
 * @returns `run`, which starts and asks when the Host wants a choice (undefined when the author cancels), and the dialog.
 */
export function useDraftGate(folder: string | undefined, { kind = 'review', save, stacked, t }: PropsLocale<'paperpanelPaper'> & {
  readonly kind?: 'review' | 'revise' | undefined
  readonly save?: (() => Promise<boolean>) | undefined
  /** The reminder opens over another dialog (开始审稿). */
  readonly stacked?: boolean | undefined
}): {
  readonly run: <T>(start: (choice?: ReviewSavedDraftChoice, savedRevisionId?: string) => Promise<T>) => Promise<T | undefined>
  readonly dialog: ReactNode
} {
  const [asking, setAsking] = useState<PendingStart>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  // The question on screen now; a save still running when it was cancelled must not start anything (Kai d6632b82).
  const current = useRef<PendingStart>()
  const run = async <T,>(start: (choice?: ReviewSavedDraftChoice, savedRevisionId?: string) => Promise<T>): Promise<T | undefined> => {
    try {
      return await start()
    } catch (error: unknown) {
      if (folder === undefined || draftGate(error) !== 'draft_needs_choice') throw error
      const draft = await refreshDraft(folder)
      if (draft === undefined) throw error
      return new Promise<T | undefined>((resolve, reject) => {
        setFailed(false)
        const pending: PendingStart = {
          draft,
          go: (choice, savedRevisionId) => {
            current.current = undefined
            setAsking(undefined)
            start(choice, savedRevisionId).then(resolve, reject)
          },
          cancel: () => { current.current = undefined; setAsking(undefined); resolve(undefined) },
        }
        current.current = pending
        setAsking(pending)
      })
    }
  }
  if (asking === undefined || folder === undefined) return { run, dialog: null }
  const { draft } = asking
  const n = draft.changes.filter(change => change.state === 'active').length
  const saveFirst = async (): Promise<void> => {
    setBusy(true)
    setFailed(false)
    try {
      const saved = save === undefined ? !isRefusal(await saveDraftNow(folder)) : await save()
      // Cancelled meanwhile: the version is saved, nothing starts.
      if (current.current !== asking) return
      // Start on the version just saved (the page's own revision is the one before it): the draft now sits on it.
      if (saved) asking.go(undefined, draftOf(folder)?.currentRevisionId)
      else setFailed(true)
    } catch (error: unknown) {
      console.warn('[paper] saving before the start failed', folder, error)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const choice = { revisionId: draft.currentRevisionId, baseRevisionId: draft.baseRevisionId, draftSeq: draft.draftSeq }
  const revise = kind === 'revise'
  const dialog = (
    <DraftDialog
      busy={busy}
      stacked={stacked}
      title={revise ? t('draft.gate.reviseTitle') : t('draft.gate.title')}
      body={revise ? t('draft.gate.reviseBody', { n, v: draft.version }) : t('draft.gate.body', { n, v: draft.version })}
      warning={failed ? t('draft.gate.saveFailed', { n: draft.nextVersion, v: draft.version }) : undefined}
      onCancel={asking.cancel}
      actions={[
        { label: t('draft.cancel'), kind: 'cancel', onClick: asking.cancel },
        { label: revise ? t('draft.gate.reviseUseSaved', { v: draft.version }) : t('draft.gate.useSaved', { v: draft.version }),
          kind: 'secondary', onClick: () => { asking.go(choice) } },
        { label: revise ? t('draft.gate.reviseSave', { n: draft.nextVersion }) : t('draft.gate.save', { n: draft.nextVersion }),
          kind: 'primary', onClick: () => { void saveFirst() } },
      ]}
    />
  )
  return { run, dialog }
}

/** A version switch waiting on the question. */
interface PendingSwitch {
  readonly target: number
  readonly go: () => void
}

/**
 * Before going back to an older version (回到第 N 版, 撤销上一版) while the draft has unsaved changes (Kai 91393f21,
 * Max 18eeb37c): 「有 N 处改动还没存 · 切到第 M 版后，这些改动留在第 V 版上，回到第 V 版时还在。」 —
 * 取消 / 照样切换 / 存为第 V+1 版再切换. The draft stays with its version; nothing is lost either way.
 * @param folder - the paper.
 * @param options - how to save (the draft bar's save when it is on screen).
 * @returns `ask(targetVersion, go)`, which goes at once without unsaved changes, and the dialog.
 */
export function useVersionSwitch(folder: string | undefined, { save, t }: PropsLocale<'paperpanelPaper'> & {
  readonly save?: (() => Promise<boolean>) | undefined
}): {
  readonly ask: (targetVersion: number, go: () => void) => void
  readonly dialog: ReactNode
} {
  const [asking, setAsking] = useState<PendingSwitch>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const current = useRef<PendingSwitch>()
  const ask = (target: number, go: () => void): void => {
    const draft = folder === undefined ? undefined : draftOf(folder)
    const unsaved = draft?.changes.filter(change => change.state === 'active').length ?? 0
    // Nothing unsaved, or the draft already sits on another version (it waits for its own): switch.
    if (draft === undefined || unsaved === 0 || draft.blocked !== undefined || target === draft.version) { go(); return }
    const pending = { target, go }
    current.current = pending
    setFailed(false)
    setAsking(pending)
  }
  const draft = folder === undefined ? undefined : draftOf(folder)
  if (asking === undefined || folder === undefined || draft === undefined) return { ask, dialog: null }
  const close = (): void => { current.current = undefined; setAsking(undefined) }
  const saveFirst = async (): Promise<void> => {
    setBusy(true)
    setFailed(false)
    try {
      const saved = save === undefined ? !isRefusal(await saveDraftNow(folder)) : await save()
      if (current.current !== asking) return
      if (saved) { close(); asking.go() } else setFailed(true)
    } catch (error: unknown) {
      console.warn('[paper] saving before the switch failed', folder, error)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const unsaved = draft.changes.filter(change => change.state === 'active').length
  const dialog = (
    <DraftDialog
      busy={busy}
      title={t('draft.switch.title', { n: unsaved })}
      body={t('draft.switch.body', { m: asking.target, v: draft.version })}
      warning={failed ? t('draft.gate.saveFailed', { n: draft.nextVersion, v: draft.version }) : undefined}
      onCancel={close}
      actions={[
        { label: t('draft.cancel'), kind: 'cancel', onClick: close },
        { label: t('draft.switch.anyway'), kind: 'secondary', onClick: () => { close(); asking.go() } },
        { label: t('draft.switch.save', { n: draft.nextVersion }), kind: 'primary', onClick: () => { void saveFirst() } },
      ]}
    />
  )
  return { ask, dialog }
}
