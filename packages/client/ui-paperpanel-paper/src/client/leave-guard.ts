/**
 * Leaving the open paper (#41, Max accept-save-v1 4; Cindy db15270a): for another paper, or for any other page of
 * the app (the layout's panel hold). The paper page, while its draft has unsaved changes, takes the step and asks
 * first (取消 / 先不存 / 存为第 N+1 版). Nothing is lost by leaving: the draft stays for the next time the paper opens,
 * so closing the window is not held.
 */

import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'

/** A leave step waiting on the question: the paper, the step, and how to save first. */
export interface LeaveAsk {
  readonly folder: string
  readonly go: () => void
  readonly save: () => Promise<boolean>
}

/** The question on screen (LeaveQuestion in shell.overlay), or null. */
export const leaveAsk = createSnapshotStore<LeaveAsk | null>(null)

/** Takes a step away from the paper; true when it will carry the step out itself (or drop it, on 取消). */
type LeaveGuard = (go: () => void) => boolean

let current: LeaveGuard | undefined

/**
 * Hold the leave step while a paper is open.
 * @param guard - the page's question.
 * @returns the release.
 */
export function holdLeave(guard: LeaveGuard): () => void {
  current = guard
  return () => { if (current === guard) current = undefined }
}

/** @returns whether the open paper took the step (it asks, then goes on or not). */
export const askLeave = (go: () => void): boolean => current?.(go) === true

/** Leave the paper: at once, or after the page's question. */
export function leavePaper(go: () => void): void {
  if (!askLeave(go)) go()
}
