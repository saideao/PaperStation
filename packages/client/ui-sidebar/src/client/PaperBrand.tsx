/**
 * PaperStation: the brand row at the top of the expanded sidebar (owner feedback 4, Max #UI-design:#32):
 * the final mark at 20px, 8px, then 「PaperStation」 at 14px / 600 in the body colour. Not a control:
 * no click, no hover. One mark for light and dark. The collapsed sidebar hides the row with it.
 */
import { useId } from 'react'
import css from './PaperBrand.module.css'

/** The product name; the same in every language. */
const PRODUCT_NAME = 'PaperStation'

/**
 * The final PaperStation mark (apps/desktop/renderer/assets/paperstation-mark-light.svg).
 * Gradient ids are scoped per instance so two marks on one page never share a definition.
 * @param props - pixel size of the square mark.
 * @returns the inline SVG, hidden from assistive technology.
 */
export function PaperStationMark({ size }: { readonly size: number }) {
  const id = useId()
  const ba = `${id}ba`
  const sa = `${id}sa`
  const ua = `${id}ua`
  const fa = `${id}fa`
  const body = 'M192.4 922.0 L296.0 500.0 C330.0 360.0 430.0 268.0 580.0 258.0 L800.0 252.0 C960.0 250.0 1072.0 370.0 '
    + '1072.0 522.0 C1072.0 680.0 968.0 786.0 836.0 796.0 L632.0 812.0 C590.4 970.0 570.4 1068.0 420.4 1070.0 '
    + 'L280.4 1054.0 C226.4 1050.0 176.4 1005.0 192.4 922.0 Z'
  return (
    <svg viewBox="124 161 1000 1000" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={ba} x1="300" y1="330" x2="1010" y2="800" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#81AAFD" />
          <stop offset=".45" stopColor="#6478FA" />
          <stop offset="1" stopColor="#8A7CFC" />
        </linearGradient>
        <linearGradient id={sa} x1="330" y1="520" x2="250" y2="940" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6478FA" stopOpacity="0" />
          <stop offset="1" stopColor="#7070FB" stopOpacity=".9" />
        </linearGradient>
        <linearGradient id={ua} x1="640" y1="740" x2="850" y2="725" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#4651EE" />
          <stop offset="1" stopColor="#4651EE" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={fa} x1="640" y1="700" x2="420" y2="990" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#DCDDF6" />
          <stop offset=".55" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#DCDDF6" />
        </linearGradient>
      </defs>
      <path d={body} fill={`url(#${ba})`} />
      <path d={body} fill={`url(#${sa})`} />
      <path d="M632.0 812.0 C646.0 730.0 672.0 668.0 716.0 656.0 L850.0 646.0 L960.0 760.0 L836.0 796.0 Z" fill={`url(#${ua})`} />
      <path
        d={'M850.0 358.0 L706.0 364.0 C600.0 370.0 548.0 420.0 512.0 500.0 L392.4 918.0 C372.4 985.0 330.4 1045.0 280.4 1054.0 '
          + 'L420.4 1070.0 C570.4 1068.0 590.4 970.0 632.0 812.0 C646.0 730.0 672.0 668.0 716.0 656.0 L850.0 646.0 '
          + 'C930.0 640.0 986.0 578.0 986.0 500.0 C986.0 420.0 930.0 356.0 850.0 358.0 Z'}
        fill="#FFFFFF"
      />
      <path
        d={'M716.0 656.0 C600.0 668.0 480.0 740.0 392.4 918.0 C372.4 985.0 330.4 1045.0 280.4 1054.0 L420.4 1070.0 '
          + 'C570.4 1068.0 590.4 970.0 632.0 812.0 C646.0 730.0 672.0 668.0 716.0 656.0 Z'}
        fill={`url(#${fa})`}
      />
      <rect x="720" y="448" width="44" height="84" rx="22" fill="#18181B" />
      <rect x="854" y="440" width="44" height="84" rx="22" fill="#18181B" />
    </svg>
  )
}

/**
 * The brand row: mark and name, left aligned with the navigation rows below it.
 * @param props - optional extra class from the sidebar layout.
 * @returns a non-interactive row that also drags the window on macOS.
 */
export function PaperBrand({ className }: { readonly className?: string }) {
  return (
    <div className={className === undefined ? css.brand : `${css.brand} ${className}`} data-paper-brand data-window-drag>
      <PaperStationMark size={20} />
      <span className={css.name}>{PRODUCT_NAME}</span>
    </div>
  )
}
