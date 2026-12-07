/** PaperPanel preview: outline glyphs for the settings sections the shared icon set has no shape for. */
import type { ReactNode } from 'react'

function Glyph({ size, children }: { size: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
  )
}

/** 外观与语言: a palette. */
export function PaletteGlyph({ size = 16 }: { size?: number }) {
  return (
    <Glyph size={size}>
      <path d="M8 2.2a5.8 5.8 0 1 0 0 11.6c.9 0 1.4-.6 1.4-1.3 0-.8-.6-1-.6-1.7 0-.7.5-1.2 1.2-1.2h1.4a2.4 2.4 0 0 0 2.4-2.4C13.8 4.6 11.2 2.2 8 2.2Z" />
      <circle cx="5.2" cy="7.2" r=".7" fill="currentColor" stroke="none" />
      <circle cx="7.4" cy="4.9" r=".7" fill="currentColor" stroke="none" />
      <circle cx="10.3" cy="5.4" r=".7" fill="currentColor" stroke="none" />
    </Glyph>
  )
}

/** 用量明细: a bar chart. */
export function BarChartGlyph({ size = 16 }: { size?: number }) {
  return (
    <Glyph size={size}>
      <path d="M2.5 13.5h11" />
      <path d="M4.5 11V8.5M8 11V4.5M11.5 11V6.8" strokeWidth="1.8" />
    </Glyph>
  )
}
