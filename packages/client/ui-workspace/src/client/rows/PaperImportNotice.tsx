/**
 * PaperPanel preview: the import notice at the top of the paper list (Max) — a format the paper service cannot read,
 * or an import that failed — so an import never fails silently. Dismissed by its close button or the next import.
 */
import { useSyncExternalStore, type ReactNode } from 'react'
import { IconCloseFillRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import type { PaperImportNotice as Notice, WorkspaceBrowserProps } from '../contract/slots.ts'
import css from './PaperImportNotice.module.css'

/**
 * @param props - the notice source, its dismissal and the browser's locale seat.
 * @returns the notice, or nothing while there is none.
 */
export function PaperImportNotice({ source, onDismiss, t }: {
  readonly source: HostObservable<Notice | null>
  readonly onDismiss: () => void
  readonly t: WorkspaceBrowserProps['t']
}): ReactNode {
  const notice = useSyncExternalStore(fn => source.subscribe(fn), () => source.getSnapshot())
  if (notice === null) return null
  return (
    <div className={css.root} role="status">
      <span className={css.text}>{notice === 'unsupported' ? t('paper.importUnsupported') : t('paper.importFailed')}</span>
      <button type="button" className={css.close} aria-label={t('paper.importDismiss')} onClick={onDismiss}>
        <IconCloseFillRegular size={12} />
      </button>
    </div>
  )
}
