import { MenuGroup } from './MenuGroup.tsx'
import { IconChevronRightOutlineRegular } from './icons/index.tsx'
import css from './PaperStationModelKeyHint.module.css'

/** @returns the first-release model group's Settings action before the user adds a key. */
export function PaperStationModelKeyHint({ t, onOpenSettings }: {
  readonly t: (key: 'paperstation.models.title' | 'paperstation.models.addKey') => string
  readonly onOpenSettings: () => void
}) {
  return <MenuGroup label={t('paperstation.models.title')}>
    <button type="button" role="menuitem" className={css.keyHint} onClick={onOpenSettings}>
      <span>{t('paperstation.models.addKey')}</span>
      <IconChevronRightOutlineRegular size={12} aria-hidden="true" />
    </button>
  </MenuGroup>
}
