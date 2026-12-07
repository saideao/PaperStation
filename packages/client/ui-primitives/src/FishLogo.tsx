import { useId } from 'react'
import type { IconProps } from './icons/props.ts'

/** Native viewBox of {@link FISH_LOGO_PATH} (width and height in user units). */
export const FISH_LOGO_VIEWBOX = { width: 1000, height: 1000 }

const VIEWBOX = '124 161 1000 1000'

/**
 * PaperStation preview: the owner's final PaperStation mark (Max brand/paperstation-final) replaces the original
 * artwork. Its body outline, exported for consumers that compose their own svg around the same geometry.
 */
export const FISH_LOGO_PATH = 'M192.4 922.0 L296.0 500.0 C330.0 360.0 430.0 268.0 580.0 258.0 L800.0 252.0 '
  + 'C960.0 250.0 1072.0 370.0 1072.0 522.0 C1072.0 680.0 968.0 786.0 836.0 796.0 L632.0 812.0 '
  + 'C590.4 970.0 570.4 1068.0 420.4 1070.0 L280.4 1054.0 C226.4 1050.0 176.4 1005.0 192.4 922.0 Z'
const FOLD = 'M632.0 812.0 C646.0 730.0 672.0 668.0 716.0 656.0 L850.0 646.0'
const PAGE = 'M850.0 358.0 L706.0 364.0 C600.0 370.0 548.0 420.0 512.0 500.0 L392.4 918.0 '
  + 'C372.4 985.0 330.4 1045.0 280.4 1054.0 L420.4 1070.0 C570.4 1068.0 590.4 970.0 632.0 812.0 '
  + 'C646.0 730.0 672.0 668.0 716.0 656.0 L850.0 646.0 C930.0 640.0 986.0 578.0 986.0 500.0 '
  + 'C986.0 420.0 930.0 356.0 850.0 358.0 Z'
const PAGE_SHADE = 'M716.0 656.0 C600.0 668.0 480.0 740.0 392.4 918.0 C372.4 985.0 330.4 1045.0 280.4 1054.0 '
  + 'L420.4 1070.0 C570.4 1068.0 590.4 970.0 632.0 812.0 C646.0 730.0 672.0 668.0 716.0 656.0 Z'

/** Light and dark of one colour: the dark theme takes the `-dark` artwork. */
const ld = (light: string, dark: string): string => `light-dark(${light}, ${dark})`
const EYE = '#18181B'
const PAGE_FILL = ld('#FFFFFF', '#F4F4F5')

/** Flat mark for 32px and below: no fold shading, bolder eyes (mark-small-light / -dark). */
function SmallMark() {
  return (
    <>
      <path d={FISH_LOGO_PATH} style={{ fill: ld('#4F5BD5', '#8B95F5') }} />
      <path d={`${FOLD} C884.0 700.0 872.0 762.0 836.0 796.0 Z`} style={{ fill: ld('#3A45BC', '#6470E6') }} />
      <path d={PAGE} style={{ fill: PAGE_FILL }} />
      <rect x="712" y="438" width="56" height="100" rx="28" fill={EYE} />
      <rect x="850" y="430" width="56" height="100" rx="28" fill={EYE} />
    </>
  )
}

/** Gradient mark for larger sizes (mark-gradient-light / -dark); ids are per instance so several can share a page. */
function GradientMark() {
  const id = useId().replace(/:/g, '')
  const stop = (offset: string, light: string, dark: string, opacity?: string) => (
    <stop offset={offset} style={{ stopColor: ld(light, dark), stopOpacity: opacity }} />
  )
  return (
    <>
      <defs>
        <linearGradient id={`${id}b`} x1="300" y1="330" x2="1010" y2="800" gradientUnits="userSpaceOnUse">
          {stop('0', '#81AAFD', '#9CC2FF')}{stop('.45', '#6478FA', '#7888F8')}{stop('1', '#8A7CFC', '#A293FB')}
        </linearGradient>
        <linearGradient id={`${id}s`} x1="330" y1="520" x2="250" y2="940" gradientUnits="userSpaceOnUse">
          {stop('0', '#6478FA', '#7888F8', '0')}{stop('1', '#7070FB', '#8A86F9', '.9')}
        </linearGradient>
        <linearGradient id={`${id}u`} x1="640" y1="740" x2="850" y2="725" gradientUnits="userSpaceOnUse">
          {stop('0', '#4651EE', '#535DE6')}{stop('1', '#4651EE', '#535DE6', '0')}
        </linearGradient>
        <linearGradient id={`${id}f`} x1="640" y1="700" x2="420" y2="990" gradientUnits="userSpaceOnUse">
          {stop('0', '#DCDDF6', '#C6C8E8')}{stop('.55', '#FFFFFF', '#F4F4F5')}{stop('1', '#DCDDF6', '#C6C8E8')}
        </linearGradient>
      </defs>
      <path d={FISH_LOGO_PATH} fill={`url(#${id}b)`} />
      <path d={FISH_LOGO_PATH} fill={`url(#${id}s)`} />
      <path d={`${FOLD} L960.0 760.0 L836.0 796.0 Z`} fill={`url(#${id}u)`} />
      <path d={PAGE} style={{ fill: PAGE_FILL }} />
      <path d={PAGE_SHADE} fill={`url(#${id}f)`} />
      <rect x="720" y="448" width="44" height="84" rx="22" fill={EYE} />
      <rect x="854" y="440" width="44" height="84" rx="22" fill={EYE} />
    </>
  )
}

const MONO_BODY = 'M192.4 922.0 L296.0 500.0 C330.0 360.0 430.0 268.0 580.0 258.0 L800.0 252.0 '
  + 'C960.0 250.0 1072.0 370.0 1072.0 522.0 C1072.0 680.0 968.0 786.0 836.0 796.0 L632.0 812.0 '
  + 'C646.0 730.0 672.0 668.0 716.0 656.0 L850.0 646.0 C930.0 640.0 986.0 578.0 986.0 500.0 '
  + 'C986.0 420.0 930.0 356.0 850.0 358.0 L706.0 364.0 C600.0 370.0 548.0 420.0 512.0 500.0 L392.4 918.0 '
  + 'C372.4 985.0 330.4 1045.0 280.4 1054.0 C226.4 1050.0 176.4 1005.0 192.4 922.0 Z'

/** Single-colour mark in currentColor (mark-mono-ink / -white): empty states, PDF footers, watermarks. */
function MonoMark() {
  return (
    <>
      <path d={MONO_BODY} fill="currentColor" />
      <rect x="720" y="448" width="44" height="84" rx="22" fill="currentColor" />
      <rect x="854" y="440" width="44" height="84" rx="22" fill="currentColor" />
    </>
  )
}

/** Product mark options. */
export interface FishLogoProps extends IconProps {
  /** `mono`: one colour (currentColor), for empty states and print; otherwise the colour mark for its size. */
  tone?: 'mono' | undefined
}

/**
 * Render the product mark (PaperStation): the flat version at 32px and below, the gradient one above (Max brand
 * README: 左栏、标签页、菜单 small; 新对话页、关于页 gradient). Follows the light or dark theme.
 * @param props.size - width and height in px (default 24).
 * @param props.className - extra class for layout placement.
 * @param props.tone - `mono` for the single-colour mark.
 * @returns the mark svg (aria-hidden; pair with the wordmark for accessibility).
 */
export function FishLogo({ size = 24, className, tone }: FishLogoProps) {
  return (
    <svg width={size} height={size} className={className} viewBox={VIEWBOX} fill="none" aria-hidden="true">
      {tone === 'mono' ? <MonoMark /> : size > 32 ? <GradientMark /> : <SmallMark />}
    </svg>
  )
}
