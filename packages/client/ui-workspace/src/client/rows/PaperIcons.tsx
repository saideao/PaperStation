/**
 * PaperPanel preview: the paper and chat glyphs of the sidebar lists (visual system v1 §5, Lucide geometry,
 * 1.75 stroke). The paper glyph carries the mark's yellow bar.
 */

/**
 * A paper: a page with the highlight bar.
 * @param props - pixel size.
 * @returns the inline SVG.
 */
export function PaperGlyph({ size = 16 }: { readonly size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <rect x="8" y="12" width="8" height="3" rx="1" fill="var(--pp-highlight, #FFC400)" stroke="none" />
    </svg>
  )
}

/**
 * A chat under a paper or in 「对话」: a speech bubble.
 * @param props - pixel size.
 * @returns the inline SVG.
 */
export function ChatGlyph({ size = 14 }: { readonly size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  )
}

/**
 * The chat bubble in a chat row's leading slot.
 * @returns the tertiary-ink glyph.
 */
export function ChatRowMark() {
  return <span style={{ display: 'inline-flex', color: 'var(--dsw-alias-label-tertiary)' }}><ChatGlyph /></span>
}
