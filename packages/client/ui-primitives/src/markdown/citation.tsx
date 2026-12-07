/**
 * PaperPanel preview: inline citation markers in assistant Markdown. The paper assistant writes a passage it quotes
 * between `⟦` and `⟧`; a surrounding {@link MarkdownCitationProvider} turns each closed marker into whatever its
 * `render` returns (the paper page draws a clickable place label). Without a provider nothing here runs and the
 * document renders exactly as before.
 *
 * The quotes never pass through the Markdown parser: each closed marker is swapped for a `⟦n⟧` placeholder before
 * parsing, so a quote with `_`, `*` or `$` in it cannot be split into emphasis or math.
 */
import { createContext, Fragment, useContext, useMemo } from 'react'
import type { Key, ReactNode } from 'react'

/** One closed marker: the passage between the brackets (whitespace collapsed), and whether it stands on a line of its own. */
export interface MarkdownCitation {
  readonly quote: string
  readonly alone: boolean
}

/** What a provider offers: how one quoted passage is drawn. */
export interface MarkdownCitations {
  /** @param citation - the marker. @returns the inline node for it. */
  readonly render: (citation: MarkdownCitation) => ReactNode
}

const MarkdownCitationContext = createContext<MarkdownCitations | undefined>(undefined)

/**
 * Draw `⟦…⟧` markers inside this subtree with `render`. Independent of the link delegate, so nesting it does not
 * replace the enclosing delegate's capabilities.
 * @param props - the renderer and the subtree.
 * @returns the scoped subtree.
 */
export function MarkdownCitationProvider(
  { render, children }: { readonly render: (citation: MarkdownCitation) => ReactNode; readonly children: ReactNode },
): ReactNode {
  const value = useMemo(() => ({ render }), [render])
  return <MarkdownCitationContext.Provider value={value}>{children}</MarkdownCitationContext.Provider>
}

/** @returns the nearest citation renderer, or undefined outside a provider. */
export function useMarkdownCitations(): MarkdownCitations | undefined {
  return useContext(MarkdownCitationContext)
}

const OPEN = '⟦'
const CLOSE = '⟧'
/** At most this many markers per answer become citations; the rest read as plain words. */
export const MAX_CITATIONS = 20
const HANDLE = /^P[0-9]{1,3}\|/u
const PLACEHOLDER = /⟦([0-9]+)⟧/gu

/**
 * Take the closed markers out of an answer.
 * A second `⟦` before the first closed drops the first; an unclosed marker (still streaming) shows its words without
 * the bracket; a stray `⟧` is dropped; an empty marker disappears.
 * @param text - the answer as written.
 * @returns the text with `⟦n⟧` placeholders, and the markers in order of n.
 */
export function extractCitations(text: string): { readonly text: string; readonly quotes: readonly MarkdownCitation[] } {
  if (!text.includes(OPEN) && !text.includes(CLOSE)) return { text, quotes: [] }
  const quotes: MarkdownCitation[] = []
  let out = ''
  let open = -1
  let from = 0
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (char === OPEN) {
      out += text.slice(from, open >= 0 ? open : index) + (open >= 0 ? text.slice(open + 1, index) : '')
      from = index
      open = index
    } else if (char === CLOSE) {
      if (open < 0) { out += text.slice(from, index); from = index + 1; continue }
      out += text.slice(from, open)
      const body = text.slice(open + 1, index).replace(HANDLE, '').replace(/\s+/gu, ' ').trim()
      if (body !== '') out += quotes.length < MAX_CITATIONS ? `${OPEN}${quotes.length}${CLOSE}` : body
      if (body !== '' && quotes.length < MAX_CITATIONS) quotes.push({ quote: body, alone: standsAlone(text, open, index) })
      open = -1
      from = index + 1
    }
  }
  out += open >= 0 ? text.slice(from, open) + text.slice(open + 1) : text.slice(from)
  return { text: out, quotes }
}

/** Whether the marker from `open` to `close` is the only thing on its line (a list dash in front is fine). */
function standsAlone(text: string, open: number, close: number): boolean {
  const lineStart = text.lastIndexOf('\n', open - 1) + 1
  const lineEnd = text.indexOf('\n', close)
  const before = text.slice(lineStart, open)
  const after = text.slice(close + 1, lineEnd < 0 ? text.length : lineEnd)
  return /^\s*(?:[-*]\s+)?$/u.test(before) && after.trim() === ''
}

/**
 * Split one parsed text node on the placeholders.
 * @param value - the text node's value.
 * @param quotes - the quotes from {@link extractCitations}.
 * @param key - the node's render key.
 * @returns the node: plain text, or text with a citation slot where each placeholder stood.
 */
export function renderCitedText(value: string, quotes: readonly MarkdownCitation[], key: Key): ReactNode {
  if (!value.includes(OPEN)) return value
  const parts: ReactNode[] = []
  let last = 0
  for (const match of value.matchAll(PLACEHOLDER)) {
    const citation = quotes[Number(match[1])]
    if (citation === undefined) continue
    if (match.index > last) parts.push(value.slice(last, match.index))
    parts.push(<CitationSlot key={`c${match.index}`} citation={citation} />)
    last = match.index + match[0].length
  }
  if (parts.length === 0) return value
  if (last < value.length) parts.push(value.slice(last))
  return <Fragment key={key}>{parts}</Fragment>
}

/** One marker in the text: the provider's drawing of the quote. */
function CitationSlot({ citation }: { readonly citation: MarkdownCitation }): ReactNode {
  const citations = useMarkdownCitations()
  return citations === undefined ? `“${citation.quote}”` : citations.render(citation)
}
