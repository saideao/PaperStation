/**
 * Language preference row registered into the General section item slot
 * (figma 501:30011 'Setting-Cell'): title + a segmented 中文 | English
 * (PaperStation preview). Registered by this package — the locale feature owns its own
 * settings surface.
 */
import type { PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { createLanguageRowStore } from './settings-store.ts'
import css from './LanguageRow.module.css'

/** Injected business face: the preference write (t rides the standard locale seat). */
export interface LanguageRowInjected {
  /** Switch the active locale (a registered locale id). */
  setLocale: (id: string) => void
}

/** Full component props: runtime share + store share + locale seat + injected face. */
export type LanguageRowComponentProps =
  PropsRuntime<'settings.general.item'> & PropsStore<ReturnType<typeof createLanguageRowStore>>
  & PropsLocale<'settings.locale'> & LanguageRowInjected

/**
 * Render the Language row.
 * @param props - composed slot props.
 * @returns the row element tree.
 */
export function LanguageRow({ t, setLocale, useStore }: LanguageRowComponentProps) {
  const active = useStore(s => s.active)
  const options = useStore(s => s.options)
  // PaperStation preview (owner 11-17, Max fa81c646): two languages, so a segmented 「中文 | English」, each in its own
  // language, instead of a menu.
  return (
    <div className={css.row}>
      <div className={css.rowText}>
        <div className={css.title}>{t('language.title')}</div>
      </div>
      <div className={css.segmented} role="radiogroup" aria-label={t('language.title')}>
        {options.map(option => (
          <button key={option.id} type="button" role="radio" aria-checked={option.id === active}
            className={option.id === active ? `${css.segment} ${css.segmentOn}` : css.segment}
            onClick={() => { if (option.id !== active) setLocale(option.id) }}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}
