import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { DesktopVersionNotice } from '../types.ts'
import css from './DesktopVersionNoticeCard.module.css'

/** Main-process reminder state and its two user actions. */
export type DesktopVersionNoticeInjected = {
  readonly hooks: { readonly versionNotice: HostObservable<DesktopVersionNotice | undefined> }
  readonly dismiss: (version: string) => Promise<void>
  readonly download: (version: string) => Promise<void>
}

type Props = PropsRuntime<'shell.overlay'> & PropsLocale<'settings'> & InjectFace<DesktopVersionNoticeInjected>

/** Non-modal reminder. It stays visible until acted on and does not move focus.
 * @param props - The pending notice, its actions and localized copy.
 * @returns A notice in the application overlay, if one is pending.
 */
export function DesktopVersionNoticeCard({ useVersionNotice, dismiss, download, t }: Props) {
  const notice = useVersionNotice(value => value)
  const [opening, setOpening] = useState(false)
  if (notice === undefined) return null
  const title = t('versionNotice.available', { version: notice.version })
  return createPortal(
    <aside className={css.card} aria-label={title}>
      <div role="status">
        <div className={css.title}>{title}</div>
        {notice.notes === undefined ? null : <div className={css.notes}>{notice.notes}</div>}
      </div>
      <div className={css.actions}>
        <Button size="sm" className={css.later} onClick={() => {
          void dismiss(notice.version).catch(() => undefined)
        }}>{t('versionNotice.later')}</Button>
        <Button size="sm" variant="primary" className={css.download} disabled={opening} onClick={() => {
          setOpening(true)
          void download(notice.version).catch(() => undefined).finally(() => { setOpening(false) })
        }}>{t('versionNotice.download')}</Button>
      </div>
    </aside>,
    document.body,
  )
}
