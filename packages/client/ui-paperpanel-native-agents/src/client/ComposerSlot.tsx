/**
 * The composer's place at the bottom of an agent conversation (Code Agent page and paper sidebar). An approval, plan or
 * question card takes that place while the agent waits — and it appears exactly where the send button was, under the
 * pointer and under a second Enter. The slot, not each card, guards it (Max e37181c8, Cindy 0fe38a9a, #底座:#55): for
 * a moment after a card arrives, clicks, Enter, Escape and Space inside the slot are swallowed, so a double-click or a
 * double Enter on send can neither refuse nor allow nor start a plan. Any card put in the slot is guarded; the composer
 * is not. Nothing looks disabled: the guard outlasts the cards' 150ms fade-in only slightly.
 */
import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react'

/** How long a newly arrived card ignores input. */
export const CARD_ARRIVAL_GUARD_MS = 500

const GUARDED_KEYS = new Set(['Enter', 'Escape', ' '])

/**
 * Hold what fills the composer's place.
 * @param props.card - the shown card's request id (each new request restarts the guard); undefined while the composer shows.
 * @param props.children - the card or the composer.
 * @returns the children in a layout-neutral wrapper (display: contents) that swallows input while a card is new.
 */
export function ComposerSlot({ card, children }: { card: string | undefined; children: ReactNode }): ReactNode {
  const guarding = useRef(false)
  // Layout effect: armed before the browser can deliver the next event to the new card.
  useLayoutEffect(() => {
    guarding.current = card !== undefined
    if (card === undefined) return
    const timer = setTimeout(() => { guarding.current = false }, CARD_ARRIVAL_GUARD_MS)
    return () => { clearTimeout(timer) }
  }, [card])
  const swallow = (event: SyntheticEvent): void => {
    if (!guarding.current) return
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    // The footer seat carries the shared size limits of the draft and of a card in its place (ui-theme base.css,
    // Max #底座:#60 3687f0b3).
    <div style={{ display: 'contents' }} data-pp-composer-slot={card === undefined ? 'composer' : 'card'} data-composer-size-limits
      onClickCapture={swallow}
      onKeyDownCapture={(event: KeyboardEvent) => { if (GUARDED_KEYS.has(event.key)) swallow(event) }}>
      {children}
    </div>
  )
}
