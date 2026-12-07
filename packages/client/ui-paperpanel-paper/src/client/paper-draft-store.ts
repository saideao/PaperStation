/**
 * Each open paper's draft, by folder (#底座:#41): the one copy the edit cards, the draft bar, the reading hint and
 * the review gate read, so a change made in one place shows in all of them. Every change goes through `changeDraft`,
 * which sends the identity the draft was read with; a stale identity (the draft changed elsewhere) reads it again.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import {
  isRefusal, readPaperDraft, saveDraft, type PaperDraftFailure, type PaperDraftIdentity, type PaperDraftSaveResult, type PaperDraftState,
} from './paper-draft-bridge.ts'

const drafts = createSnapshotStore<ReadonlyMap<string, PaperDraftState>>(new Map())
const reading = new Map<string, Promise<PaperDraftState | undefined>>()
/** How many states each paper has shown: a read answered after a newer state arrived is dropped. */
const shownCount = new Map<string, number>()

function put(folder: string, draft: PaperDraftState): void {
  const current = drafts.getSnapshot().get(folder)
  // Two changes in flight: the earlier draft sequence on the same base does not replace the later one.
  if (current !== undefined && current.baseRevisionId === draft.baseRevisionId && current.draftSeq > draft.draftSeq) return
  shownCount.set(folder, (shownCount.get(folder) ?? 0) + 1)
  drafts.set(new Map(drafts.getSnapshot()).set(folder, draft))
}

/**
 * Read the paper's draft again (after a card arrives, a version is saved, or the source is edited).
 * @param folder - the paper.
 * @returns the draft, or undefined when it could not be read (the last one stays shown).
 */
export function refreshDraft(folder: string): Promise<PaperDraftState | undefined> {
  const pending = reading.get(folder)
  if (pending !== undefined) return pending
  // A build without the draft service throws on the call itself; that reads as no draft, like any failed read.
  // A read sent before a save and answered after it would put back 「第 N 版 · X 处未存」 (Kai d6632b82): a state that
  // arrived meanwhile (the save's receipt, a change's answer) is newer, so this answer is dropped.
  const sentAt = shownCount.get(folder) ?? 0
  const next = Promise.resolve().then(() => readPaperDraft(folder)).then((draft) => {
    if ((shownCount.get(folder) ?? 0) !== sentAt) return draftOf(folder) ?? draft
    put(folder, draft)
    return draft
  }, (error: unknown) => {
    console.warn('[paper] reading the draft failed', error)
    return undefined
  }).finally(() => { reading.delete(folder) })
  reading.set(folder, next)
  return next
}

/** The draft as last read, without reading it. */
export const draftOf = (folder: string): PaperDraftState | undefined => drafts.getSnapshot().get(folder)

/**
 * Change the draft. A refusal leaves it as it was; a stale one reads the draft again and, when `retry` is set (the
 * author's intent does not depend on what else changed: accept this card, undo this change), tries once more.
 * @param folder - the paper.
 * @param change - the call, given the identity to send.
 * @param retry - whether to try again on a stale draft.
 * @returns the new draft, or the refusal.
 */
export async function changeDraft(
  folder: string,
  change: (identity: PaperDraftIdentity) => Promise<PaperDraftState | PaperDraftFailure>,
  retry = true,
): Promise<PaperDraftState | PaperDraftFailure> {
  const draft = draftOf(folder) ?? await refreshDraft(folder)
  if (draft === undefined) return { status: 'refused', reason: 'write_failed' }
  const answer = await change(identityOf(draft))
  if (!isRefusal(answer)) {
    put(folder, answer)
    return answer
  }
  if (answer.reason !== 'stale_draft') return answer
  const fresh = await refreshDraft(folder)
  if (!retry || fresh === undefined) return answer
  const again = await change(identityOf(fresh))
  if (!isRefusal(again)) put(folder, again)
  return again
}

/** Show a draft a call returned outside `changeDraft` (a save's receipt carries the new one). */
export const showDraft = (folder: string, draft: PaperDraftState): void => { put(folder, draft) }

export const identityOf = (draft: PaperDraftIdentity): PaperDraftIdentity =>
  ({ baseRevisionId: draft.baseRevisionId, draftSeq: draft.draftSeq })

/**
 * The paper's draft, read on first use.
 * @param folder - the paper, or undefined when no paper is open.
 * @returns the draft once read.
 */
export function usePaperDraft(folder: string | undefined): PaperDraftState | undefined {
  const all = useSyncExternalStore(listener => drafts.subscribe(listener), () => drafts.getSnapshot())
  useEffect(() => {
    if (folder !== undefined && !drafts.getSnapshot().has(folder)) void refreshDraft(folder)
  }, [folder])
  return folder === undefined ? undefined : all.get(folder)
}

let saveSerial = 0
/** A fresh id for one press of 存为第 N+1 版 (the service answers a repeated id with the same receipt). */
export function saveRequestId(): string {
  saveSerial += 1
  return `save-${Date.now().toString(36)}-${saveSerial}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Save the draft as the next version where no draft bar is on screen (the review and leave reminders on other tabs).
 * @param folder - the paper.
 * @returns the receipt; a saved draft is shown at once.
 */
export async function saveDraftNow(folder: string): Promise<PaperDraftSaveResult> {
  const draft = draftOf(folder) ?? await refreshDraft(folder)
  if (draft === undefined) return { status: 'refused', reason: 'write_failed' }
  const result = await saveDraft(folder, identityOf(draft), saveRequestId())
  if (isRefusal(result)) void refreshDraft(folder)
  else put(folder, result.draft)
  return result
}

/** The draft sequence each paper's draft was found at after a restart, and the papers the author has left since. */
const restoredFound = new Map<string, number>()
const restoredLeft = new Set<string>()

/** @returns the sequence a restored draft was found at, or undefined once the author has left the paper. */
export function noteRestored(folder: string, draftSeq: number): number | undefined {
  if (restoredLeft.has(folder)) return undefined
  if (!restoredFound.has(folder)) restoredFound.set(folder, draftSeq)
  return restoredFound.get(folder)
}

/** The author left the paper: its 「找回来了」 note is done for this run. */
export const leftRestored = (folder: string): void => { restoredLeft.add(folder) }

/** Forget every draft (tests). */
export function resetDrafts(): void {
  reading.clear()
  restoredFound.clear()
  restoredLeft.clear()
  shownCount.clear()
  drafts.set(new Map())
}
