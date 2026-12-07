/** Installed release version in General Settings for Web and Desktop. */
import type { PropsLocale, PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { useEffect, useState } from 'react'
import css from './CurrentVersionRow.module.css'
import { isChinese } from './pp-language.ts'

/**
 * Render the version embedded by the client build; partial builds without metadata omit the row.
 * @param props - runtime share and localized copy.
 * @returns the current release label, or nothing when build metadata is absent.
 */
export function CurrentVersionRow({ t }: PropsRuntime<'settings.general.item'> & PropsLocale<'settings'>) {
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
