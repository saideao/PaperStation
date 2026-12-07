/**
 * The PaperStation mark in one colour (Max, #底座:#104): currentColor fill, the turned-page corner at 45%, the eyes cut
 * out. Replaces the upstream FishLogo in PaperStation's own views; FishLogo itself stays as it is.
 * Same drawing as ui-chat's assets/paperstation-mark-mono.svg (Max's file).
 */
import type { ReactNode } from 'react'

const BODY = 'M192.4 922.0 L296.0 500.0 C330.0 360.0 430.0 268.0 580.0 258.0 L800.0 252.0 C960.0 250.0 1072.0 370.0 1072.0 522.0 C1072.0 680.0 968.0 786.0 836.0 796.0 L632.0 812.0 C590.4 970.0 570.4 1068.0 420.4 1070.0 L280.4 1054.0 C226.4 1050.0 176.4 1005.0 192.4 922.0 Z M716.0 656.0 C600.0 668.0 480.0 740.0 392.4 918.0 C372.4 985.0 330.4 1045.0 280.4 1054.0 L420.4 1070.0 C570.4 1068.0 590.4 970.0 632.0 812.0 C646.0 730.0 672.0 668.0 716.0 656.0 Z M742 448a22 22 0 0 1 22 22v40a22 22 0 0 1-44 0v-40a22 22 0 0 1 22-22z M876 440a22 22 0 0 1 22 22v40a22 22 0 0 1-44 0v-40a22 22 0 0 1 22-22z'
const CORNER = 'M716.0 656.0 C600.0 668.0 480.0 740.0 392.4 918.0 C372.4 985.0 330.4 1045.0 280.4 1054.0 L420.4 1070.0 C570.4 1068.0 590.4 970.0 632.0 812.0 C646.0 730.0 672.0 668.0 716.0 656.0 Z'

/** @returns the decorative mark, `size` px square, coloured by the surrounding text colour. */
export function PaperStationMark({ size = 16, className }: { readonly size?: number; readonly className?: string | undefined }): ReactNode {
  return (
    <svg className={className} width={size} height={size} viewBox="124 161 1000 1000" aria-hidden="true" data-pp-mark="">
      <path fill="currentColor" fillRule="evenodd" d={BODY} />
      <path fill="currentColor" fillOpacity={0.45} d={CORNER} />
    </svg>
  )
}
