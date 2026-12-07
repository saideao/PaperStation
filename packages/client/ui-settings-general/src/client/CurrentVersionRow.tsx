/** Installed release version in General Settings for Web and Desktop. */
import type { InjectFace, PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { Button, IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { DesktopVersionNoticeResult } from '../types.ts'
import { useEffect, useState } from 'react'
import css from './CurrentVersionRow.module.css'
import { isChinese } from './pp-language.ts'

type CheckVersionProps = {
  readonly checkVersion?: () => Promise<DesktopVersionNoticeResult>
}

/**
 * Render the version embedded by the client build; partial builds without metadata omit the row.
 * @param props - runtime share and localized copy.
 * @returns the current release label, or nothing when build metadata is absent.
 */
export function CurrentVersionRow({ t, checkVersion }: PropsRuntime<'settings.general.item'> & PropsLocale<'settings'>
  & InjectFace<CheckVersionProps>) {
  const version = process.env.DSH_CLIENT_VERSION
  if (version === undefined) return null
  // PaperPanel preview: the product's own version plus the build's short commit; the dsh base version only in
  // developer mode, as 「底座 …」.
  const product = document.documentElement.dataset.ppVersion
  const commit = process.env.DSH_CLIENT_COMMIT_HASH?.slice(0, 7)
  // #UI-design:#25: 「预览版」 / 「底座」 in English too.
  const chinese = isChinese()
  const label = product === undefined ? version
    : `${t('pp.version.preview', { version: product })}${commit === undefined ? '' : ` · ${commit}`}`
  const dev = document.documentElement.hasAttribute('data-pp-dev-mode')
  return (
    <div className={css.row}>
      <span className={css.text}>
        {t('general.currentVersion', { version: label })}
        {dev && product !== undefined ? ` · ${chinese ? '底座' : 'base'} ${version}` : null}
      </span>
      <CopyVersion text={label} t={t} />
      {checkVersion === undefined ? null : <CheckVersion check={checkVersion} t={t} />}
    </div>
  )
}

/** PaperStation preview (Max a9642fe1): 「复制」 beside the version, for pasting it into a problem report. */
function CopyVersion({ text, t }: { text: string; t: TranslateNS<'settings'> }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => { setCopied(false) }, 1500)
    return () => { clearTimeout(timer) }
  }, [copied])
  return (
    <button type="button" className={css.copy} onClick={() => {
      void navigator.clipboard.writeText(text).then(() => { setCopied(true) }, () => undefined)
    }}>
      {t(copied ? 'pp.copied' : 'pp.version.copy')}
    </button>
  )
}

/** An explicit check gives feedback in the settings row. Background results use the app overlay. */
function CheckVersion({ check, t }: {
  readonly check: () => Promise<DesktopVersionNoticeResult>
  readonly t: TranslateNS<'settings'>
}) {
  const [result, setResult] = useState<DesktopVersionNoticeResult | { kind: 'checking' }>()
  useEffect(() => {
    if (result?.kind !== 'current') return
    const timer = setTimeout(() => { setResult(undefined) }, 3_000)
    return () => { clearTimeout(timer) }
  }, [result])
  const checking = result?.kind === 'checking'
  const message = result?.kind === 'available' ? t('versionNotice.available', { version: result.version })
    : result?.kind === 'current' ? t('versionNotice.current')
      : result?.kind === 'failed' ? t('versionNotice.failed') : ''
  return (
    <div className={css.check}>
      <span role="status" className={css.checkStatus} data-available={result?.kind === 'available' || undefined}>
        {message}
      </span>
      <Button size="sm" className={css.checkButton} disabled={checking}
        icon={checking ? <IconLoadingOutlineRegular className={css.spinner} aria-hidden="true" /> : undefined}
        onClick={() => {
          setResult({ kind: 'checking' })
          void check().then(setResult, () => { setResult({ kind: 'failed' }) })
        }}>
        {t(checking ? 'versionNotice.checking' : 'versionNotice.check')}
      </Button>
    </div>
  )
}
