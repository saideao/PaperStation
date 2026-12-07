/**
 * A passage the assistant quoted (`⟦…⟧` in its answer), drawn as a small place label (Max 0fc39925): 「第 3 页 · §3.1」.
 * Click shows the passage in the reading view. A quote that does not land in exactly one place, word for word, never
 * becomes a label: it stays the quoted words in plain text, never a dead link.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { readCitePlace, type CitePlace } from './papers-bridge.ts'
import css from './CitationChip.module.css'

/** The two strings the chip shows. */
export type CiteText = (key: 'assistant.cite.place' | 'assistant.cite.hint', values?: { readonly page: number }) => string

/** What the page needs to show a citation on its pages. */
export interface CiteTarget {
  readonly folder: string
  /** The version whose pages are shown. */
  readonly revisionId: string
  readonly onShow: ((place: CitePlace) => void) | undefined
}

/** Most characters of the quoted words kept in the answer; a longer passage shows its start and end (the card has it all). */
const SHOWN_CHARS = 80

/**
 * @param quote - the quoted passage.
 * @returns the passage as it reads in the answer: whole, or 「start … end」 when longer than 80 characters, cut between
 * words (by character in a text without spaces, such as Chinese).
 */
export function shortenQuote(quote: string): string {
  const chars = [...quote]
  if (chars.length <= SHOWN_CHARS) return quote
  const side = Math.floor((SHOWN_CHARS - 3) / 2)
  const words = quote.split(/\s+/u).filter(word => word !== '')
  if (words.length < 6) return `${chars.slice(0, side).join('').trimEnd()} … ${chars.slice(-side).join('').trimStart()}`
  const head: string[] = []
  const tail: string[] = []
  let used = 0
  for (const word of words) { if (used + [...word].length > side) break; head.push(word); used += [...word].length + 1 }
  used = 0
  for (const word of [...words].reverse()) { if (used + [...word].length > side) break; tail.unshift(word); used += [...word].length + 1 }
  return `${head.join(' ')} … ${tail.join(' ')}`
}

/**
 * One quoted passage of an answer.
 * @param props - the passage, the paper's pages it is placed on, and the locale.
 * @returns the place label once the passage is found in exactly one place, the plain quoted words before and otherwise.
 */
export function CitationChip(
  { quote, alone, target, t }: { readonly quote: string; readonly alone: boolean; readonly target: CiteTarget; readonly t: CiteText },
): ReactNode {
  const { folder, revisionId, onShow } = target
  const [place, setPlace] = useState<CitePlace | null>(null)
  const [open, setOpen] = useState(false)
  const cardId = useId()
  // The card opens under the label but stays inside the assistant panel (the label can sit near its right edge).
  const wrap = useRef<HTMLSpanElement>(null)
  const [fit, setFit] = useState<{ readonly shift: number; readonly maxWidth: number | undefined }>({ shift: 0, maxWidth: undefined })
  useLayoutEffect(() => {
    if (!open || wrap.current === null) return
    const area = wrap.current.closest('[data-pp-assistant]')?.getBoundingClientRect()
    const card = wrap.current.querySelector(`.${css.card ?? ''}`)?.getBoundingClientRect()
    const chip = wrap.current.getBoundingClientRect()
    if (area === undefined || card === undefined) return
    const width = Math.min(card.width, area.width - 24)
    const shift = Math.min(0, area.right - 12 - (chip.left + width)) + Math.max(0, area.left + 12 - chip.left)
    setFit({ shift, maxWidth: area.width - 24 })
  }, [open])
  useEffect(() => {
    let live = true
    setPlace(null)
    readCitePlace(folder, quote, revisionId).then((found) => { if (live) setPlace(found) }, (error: unknown) => {
      console.warn('[paper] a quoted passage was not placed', error)
    })
    return () => { live = false }
  }, [folder, revisionId, quote])
  if (place === null || onShow === undefined) {
    return <span className={alone ? css.block : css.plain}>“{shortenQuote(quote)}”</span>
  }
  const label = place.section === undefined ? t('assistant.cite.place', { page: place.page })
    : `${t('assistant.cite.place', { page: place.page })} · ${place.section}`
  const cardStyle = { left: fit.shift, ...(fit.maxWidth === undefined ? {} : { maxWidth: Math.min(360, fit.maxWidth) }) }
  const chip = (
    <span ref={wrap} className={css.wrap} onMouseEnter={() => { setOpen(true) }} onMouseLeave={() => { setOpen(false) }}>
      <button type="button" className={css.chip} aria-describedby={open ? cardId : undefined}
        onFocus={() => { setOpen(true) }} onBlur={() => { setOpen(false) }} onClick={() => { onShow(place) }}>
        <svg className={css.icon} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" />
        </svg>
        {label}
      </button>
      {open && (
        <span className={css.card} id={cardId} role="tooltip" style={cardStyle}>
          <span className={css.cardQuote}>“{quote}”</span>
          <span className={css.cardHint}>{t('assistant.cite.hint')}</span>
        </span>
      )}
    </span>
  )
  // The words stay in the sentence, quieter, and the label follows; a marker alone on its line is a quote block
  // (2px bar on the left) with the label at its end.
  const words = <span className={css.quoted}>“{shortenQuote(quote)}”</span>
  return alone ? <span className={css.block}>{words} {chip}</span> : <>{words} {chip}</>
}
