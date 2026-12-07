/**
 * The leave reminder over the whole window (#41, Max accept-save-v1 4): drawn in `shell.overlay`, so it sits above the
 * sidebar drawer at the minimum width, where a leave step usually starts. 取消 stays; 先不存 goes on (the draft stays
 * for next time); 存为第 N+1 版 saves, then goes on; a failed save stays here with everything kept.
 */
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { DraftDialog } from './DraftDialogs.tsx'
import { leaveAsk } from './leave-guard.ts'
import { usePaperDraft } from './paper-draft-store.ts'

/**
 * @param props - the paper page's words.
 * @returns the question while a leave step waits on it.
 */
export function LeaveQuestion({ t }: PropsLocale<'paperpanelPaper'>): ReactNode {
  const ask = useSyncExternalStore(listener => leaveAsk.subscribe(listener), () => leaveAsk.getSnapshot())
  const draft = usePaperDraft(ask?.folder)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (ask === null || draft === undefined) return null
  const unsaved = draft.changes.filter(change => change.state === 'active').length
  const close = (): void => { setFailed(false); leaveAsk.set(null) }
  const save = (): void => {
    setBusy(true)
    void ask.save().then((saved) => {
      // Cancelled while saving (Kai d6632b82): the version is saved, the page stays.
      if (leaveAsk.getSnapshot() !== ask) return
      if (saved) { close(); ask.go() } else setFailed(true)
    }, () => { setFailed(true) }).finally(() => { setBusy(false) })
  }
  return (
    <DraftDialog busy={busy}
      title={t('draft.leave.title', { n: unsaved })} body={t('draft.leave.body')}
      warning={failed ? t('draft.gate.saveFailed', { n: draft.nextVersion, v: draft.version }) : undefined}
      onCancel={close}
      actions={[
        { label: t('draft.cancel'), kind: 'cancel', onClick: close },
        { label: t('draft.leave.skip'), kind: 'secondary', onClick: () => { close(); ask.go() } },
        { label: t('draft.leave.save', { n: draft.nextVersion }), kind: 'primary', onClick: save },
      ]} />
  )
}
