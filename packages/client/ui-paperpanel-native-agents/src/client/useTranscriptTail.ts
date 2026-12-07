/**
 * The agent transcript's tail, on the Code Agent page and in the paper sidebar (#底座:#60, Cindy cb393af6, Max c8ac76c7):
 * a reader within 48px of the end follows new output; one who scrolled further up stays where they are and gets the
 * shared 「回到底部」 control. The bottom slot (ComposerSlot) swaps the composer for a card and back, which changes the
 * scrollport's height; while following, the shared ScrollTailAnchor keeps the settled tail from being clamped
 * backwards by such a swap (reserve before following, reclaim as content grows). Chat uses the same anchor.
 *
 * Only the reader decides whether they follow: a scroll counts as theirs when it comes with their input on the
 * scrollport (the same reading inputs Chat's viewport counts). Layout also moves the position: a window resize changes
 * the panel's height and then its width in separate steps, and the sidebar showing again as a drawer reflows the
 * text. Such a scroll leaves a following reader following, back at the end (Cindy #底座:#63 cc192fac 3).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject, type UIEvent } from 'react'
import { isNearScrollEnd, ScrollTailAnchor } from '@deepseek-ai/dsh-client-ui-primitives'

/**
 * Reader input that may move the transcript, as Chat's viewport counts it, plus focus moving into it: Tab to a button
 * up in the transcript scrolls it into view, and that scroll is the reader's (Kai #底座:#63 c47676e0).
 */
const READING_INTENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'beforematch', 'focusin'] as const
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])
/** How long a scroll after reader input still counts as theirs: smooth and momentum scrolls run on after the input. */
export const READING_MS = 1000

export interface TranscriptTail {
  /** The space after the transcript the anchor sizes; render it as the scrollport's last child. */
  readonly spacer: RefObject<HTMLDivElement>
  /** Attach to the scrollport. */
  readonly onScroll: (event: UIEvent<HTMLElement>) => void
  /** Whether the reader scrolled away from the end (show 「回到底部」). */
  readonly away: boolean
  /** Smoothly return to the end and follow again. */
  readonly toBottom: () => void
}

/**
 * Follow the transcript's tail.
 * @param scroller - the transcript's scrollport.
 * @param content - anything that changes when the transcript's content does (a new value re-follows before paint).
 * @returns the spacer ref, the scroll handler and the 「回到底部」 state.
 */
export function useTranscriptTail(scroller: RefObject<HTMLElement | null>, content: unknown): TranscriptTail {
  const spacer = useRef<HTMLDivElement>(null)
  const anchor = useRef<ScrollTailAnchor | null>(null)
  anchor.current ??= new ScrollTailAnchor()
  const following = useRef(true)
  // A smooth return to the end passes positions far from it; they are not the reader scrolling away.
  const returning = useRef(false)
  const [away, setAway] = useState(false)
  // The reader's latest input: until when a scroll is theirs, and whether a pointer (a scrollbar drag) is still down.
  const reading = useRef({ until: 0, pressed: false })
  const follow = useCallback(() => {
    const element = scroller.current
    const room = spacer.current
    const tail = anchor.current
    if (element === null || room === null || tail === null || !following.current) return
    tail.reclaim(element, room)
    tail.reserve(element, room, { allowHeightChange: true })
    element.scrollTop = element.scrollHeight
    tail.record(element)
  }, [scroller])
  // Content first: before paint, so a swap never shows a frame at the old position.
  useLayoutEffect(follow, [content, follow])
  // The bottom slot changing height resizes the scrollport. The scrollport mounts later than the page (after the agent
  // or conversation is chosen) and may be replaced, so every commit checks which element is observed.
  const observed = useRef<{ element: HTMLElement; detach: () => void } | null>(null)
  useLayoutEffect(() => {
    const element = scroller.current
    if (observed.current?.element === element) return
    observed.current?.detach()
    observed.current = null
    if (element === null) return
    const observer = new ResizeObserver(follow)
    observer.observe(element)
    const intent = (event: Event) => {
      if (event.type === 'keydown' && (!(event instanceof KeyboardEvent) || !SCROLL_KEYS.has(event.key))) return
      if (event.type === 'pointerdown') reading.current.pressed = true
      reading.current.until = performance.now() + READING_MS
    }
    const released = () => {
      if (!reading.current.pressed) return
      reading.current.pressed = false
      reading.current.until = performance.now() + READING_MS
    }
    for (const type of READING_INTENTS) element.addEventListener(type, intent, { passive: true, capture: true })
    for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, released, true)
    observed.current = {
      element,
      detach: () => {
        observer.disconnect()
        for (const type of READING_INTENTS) element.removeEventListener(type, intent, true)
        for (const type of ['pointerup', 'pointercancel'] as const) window.removeEventListener(type, released, true)
      },
    }
  })
  useEffect(() => {
    // A window resize is a new layout, not a swap: the recorded tail no longer applies.
    const resized = () => { anchor.current?.clear() }
    window.addEventListener('resize', resized)
    return () => {
      window.removeEventListener('resize', resized)
      observed.current?.detach()
      observed.current = null
    }
  }, [])
  const onScroll = useCallback((event: UIEvent<HTMLElement>) => {
    const element = event.currentTarget
    const near = isNearScrollEnd(element)
    if (returning.current) {
      if (near) returning.current = false
      return
    }
    if (!reading.current.pressed && performance.now() >= reading.current.until) {
      // Layout moved the position, not the reader: whether they follow stands, and a following reader stays at the end.
      follow()
      return
    }
    if (!near) anchor.current?.clear()
    if (spacer.current !== null) anchor.current?.reclaim(element, spacer.current)
    following.current = near
    setAway(!near)
  }, [follow])
  const toBottom = useCallback(() => {
    const element = scroller.current
    if (element === null) return
    following.current = true
    returning.current = true
    setAway(false)
    element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' })
  }, [scroller])
  return { spacer, onScroll, away, toBottom }
}
