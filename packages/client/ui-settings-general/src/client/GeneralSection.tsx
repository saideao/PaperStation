/** The General section: one column rendering feature-owned item contributions. */
import { Fragment, useCallback, useContext, useState } from 'react'
import { Card, PaperPanelGeneralMode } from './PaperPanelSections.tsx'
import type { PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import css from './GeneralSection.module.css'
import { LicensesPage } from './LicensesPage.tsx'

// PaperStation (17n, Max 350f64e8): 外观与语言 in two groups like the page's name — 外观 (theme and font size) and 语言.
const APPEARANCE_GROUPS = [
  { title: 'pp.group.appearance', items: ['appearance', 'font-size'] },
  { title: 'pp.group.language', items: ['language'] },
] as const
// PaperStation preview (Max 1fe96cfa, a9642fe1): no developer rows (性能与用量 is the per-reply developer view); the rest in
// two groups, 「对话」 and 「其他」.
const MORE_GROUPS = [
  { title: 'pp.group.conversation', items: ['permission', 'composer-enter', 'link-opening', 'transcript-view'] },
  { title: 'pp.group.other', items: ['shortcuts', 'current-version'] },
] as const

/** Full component props: section owner share plus item render share. */
export type GeneralSectionComponentProps =
  PropsRuntime<'settings.section'> & PropsRenderSlots<'settings.general.item'> & PropsLocale<'settings'>

/**
 * Render the General section content column.
 * @param props - composed slot props (contract/slots.ts).
 * @returns the section element tree.
 */
export function GeneralSection({ renderSlot, t }: GeneralSectionComponentProps) {
  const mode = useContext(PaperPanelGeneralMode)
  // PaperStation (Max brand/licenses-page): 「开源许可」 opens in place of 更多设置's rows and comes back the same way.
  const [licenses, setLicenses] = useState(false)
  const back = useCallback(() => { setLicenses(false) }, [])
  if (mode === 'pp-more' && licenses) return <div className={css.section}><LicensesPage onBack={back} t={t} /></div>
  return (
    <div className={css.section}>
      {/* PaperPanel preview: the same rows split into two pages, 外观与语言 and 更多设置. */}
      {/* PaperStation (17n, Max e729543a): both pages put their small titles outside the card; 外观's own row title
          gives way to the group title, while the one-row 语言 card keeps its row title. */}
      {mode === 'pp-appearance' ? APPEARANCE_GROUPS.map(group => (
        <div key={group.title} className={css.group} data-pp-appearance-group={group.title === 'pp.group.appearance' ? '' : undefined}>
          <h3 className={css.groupTitle}>{t(group.title)}</h3>
          <Card>
            {group.items.map(id => <Fragment key={id}>{renderSlot('settings.general.item', {}, { only: id })}</Fragment>)}
          </Card>
        </div>
      )) : MORE_GROUPS.map(group => (
        <div key={group.title} className={css.group}>
          <h3 className={css.groupTitle}>{t(group.title)}</h3>
          <Card>
            {group.items.map(id => <Fragment key={id}>{renderSlot('settings.general.item', {}, { only: id })}</Fragment>)}
          </Card>
        </div>
      ))}
      {mode === 'pp-more' && (
        <button type="button" className={css.licensesLink} onClick={() => { setLicenses(true) }}>
          {t('licenses.title')}
        </button>
      )}
    </div>
  )
}
