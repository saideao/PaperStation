import { IconChevronDownOutlineRegular } from './icons/index.tsx'
import css from './ScrollToBottomButton.module.css'

/** Floating transcript control. The caller supplies the layout anchor and label. */
export function ScrollToBottomButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className={css.button} aria-label={label} data-scroll-to-bottom onClick={onClick}>
      <IconChevronDownOutlineRegular />
    </button>
  )
}
