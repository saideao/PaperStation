/** Anchor-preserving tooltips; an optional body portal escapes clipping containers and stacking contexts that cap the bubble's z-index. */

import { cloneElement, createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import type { FocusEventHandler, MouseEventHandler, MutableRefObject, PointerEventHandler, ReactElement, Ref, RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ShortcutKeys } from './ShortcutKeys.tsx'
import { placeTooltip, type TooltipSide } from './tooltip-placement.ts'
import { useDismissOnOutsidePointer } from './useDismissOnOutsidePointer.ts'
import css from './Tooltip.module.css'
// Tooltips take the wide answer — any key returns to the keyboard. Focus rings read the
// narrower `data-input-modality` attribute the same module publishes.
import { pointerModality } from './input-modality.ts'

export type { TooltipSide } from './tooltip-placement.ts'

/**
 * Suppression channel for nested tooltips: a visible descendant tooltip
 * withdraws the enclosing tooltip while its bubble is shown.
 */
export const TooltipSuppression = createContext<((suppressed: boolean) => void) | null>(null)

/** Props Tooltip injects into its anchor child; the child's own handlers are chained ahead of the tooltip's. */
interface AnchorProps {
  'aria-describedby'?: string | undefined
  ref?: Ref<HTMLElement> | undefined
  onPointerEnter?: PointerEventHandler | undefined
  onPointerLeave?: PointerEventHandler | undefined
  onPointerDown?: PointerEventHandler | undefined
  onClick?: MouseEventHandler | undefined
  onFocus?: FocusEventHandler | undefined
  onBlur?: FocusEventHandler | undefined
}

type TooltipLabel = string | (() => string)

/**
 * Tooltip behaviour the theme owns (ui-theme base.css, overridden per product theme): hover delay, the window after a
 * bubble hides in which the next one shows at once, and the anchor gaps. Read when a bubble is about to show, so a
 * theme switch applies to the next bubble; unset values (no theme loaded) keep the bubble immediate with the old gaps.
 */
function themeTiming(): { delay: number; skipDelay: number; gap: number; sideGap: number } {
  const style = getComputedStyle(document.body)
  const read = (name: string, fallback: number): number => {
    const value = style.getPropertyValue(name).trim()
    const number = Number.parseFloat(value)
    if (!Number.isFinite(number)) return fallback
    return value.endsWith('ms') ? number : value.endsWith('s') ? number * 1000 : number
  }
  return {
    delay: read('--dsw-tooltip-delay', 0),
    skipDelay: read('--dsw-tooltip-skip-delay', 0),
    gap: read('--dsw-tooltip-gap', 8),
    sideGap: read('--dsw-tooltip-side-gap', 10),
  }
}

/** Bubbles on screen now, and when the last one hid: a bubble shown within the skip window of another shows at once. */
const shared = { open: 0, lastHidden: Number.NEGATIVE_INFINITY }

/** Whether an element cuts its text: an ellipsis across, or a line clamp or hidden overflow down. */
function cuts(el: HTMLElement): boolean {
  if (el.scrollWidth > el.clientWidth) return true
  if (el.scrollHeight <= el.clientHeight) return false
  const style = getComputedStyle(el)
  return style.overflowY !== 'visible' || (style.webkitLineClamp !== '' && style.webkitLineClamp !== 'none')
}

function clipped(anchor: HTMLElement): boolean {
  return [anchor, ...anchor.querySelectorAll<HTMLElement>('*')].some(el => el instanceof HTMLElement && cuts(el))
}

/**
 * Attach a hover/focus tooltip to an anchor element.
 * @param props.label - bubble text, or a resolver read when the bubble is about to show; an empty string shows only
 * shortcut keys, and a resolver answering an empty string with no keys shows nothing that time.
 * @param props.shortcutKeys - effective key labels rendered as platform-formatted keycaps after optional text.
 * @param props.side - preferred placement (default 'right'); fitting tries the opposite then perpendicular sides.
 * @param props.align - horizontal anchor-edge alignment for 'bottom'/'top' bubbles: 'end' pins
 * the bubble's right edge to the anchor's (for anchors beside other hover surfaces the centered
 * bubble would overlap); default 'center'. Horizontal placements ignore it.
 * @param props.portal - render the bubble under document.body, so an ancestor's clipping or its
 * stacking context (which confines the bubble's z-index to that context) cannot hide it.
 * Timing, gaps and the width cap are theme tokens (`--dsw-tooltip-delay`, `-skip-delay`, `-gap`, `-side-gap`,
 * `-max-width`), never per call site, so every bubble in a product behaves alike: hover waits the delay unless another
 * bubble is open or hid within the skip window; keyboard focus shows at once. Blur, click, mouse leave, disabling, and
 * unmount cancel a pending show.
 * @param props.disabled - suppress the bubble while true; the anchor renders identically so
 * toggling never remounts it (which would cut its CSS transitions).
 * @param props.openOnClick - clicking or tapping also pins the bubble for reading; another click, Escape,
 * Tab, or an outside pointerdown dismisses it. Defaults to false for ordinary action tooltips.
 * @param props.onlyWhenClipped - show the bubble only when the anchor or an HTML element inside it
 * cuts its text — overflows across, or down past a line clamp or hidden overflow — measured when the bubble is
 * about to show; for labels that repeat text an ellipsis or clamp may cut off. Defaults to false.
 * @param props.placeAgainst - the element the bubble is placed against, when that is not the anchor itself: a link
 * inside a notice bar explains the whole bar, so its bubble opens beside the bar (with the theme gap) instead of over
 * the bar's words. The anchor still hovers, pins and is described by it. Defaults to the anchor.
 * @param props.children - a single anchor element; its own ref (callback or object) is forwarded alongside the tooltip's.
 * @returns the cloned anchor plus a fixed-position bubble, optionally portaled to the body.
 * The bubble stays hidden until ResizeObserver supplies its size for viewport fitting; clicking the
 * anchor dismisses the bubble unless openOnClick is enabled, and focus arriving after a pointer
 * interaction (a closing menu refocusing its trigger) never raises it. Touch cannot trigger hover
 * tooltips; tapping still invokes the child's action and can open an openOnClick explanation.
 * When no side fits, the viewport-bounded fallback may overlap the anchor; oversized content is scrollable when pinned.
 */
export function Tooltip({ label, shortcutKeys, side = 'right', align = 'center', disabled = false, portal = false, openOnClick = false, onlyWhenClipped = false, placeAgainst, children }: { label: TooltipLabel; shortcutKeys?: readonly string[] | undefined; side?: TooltipSide; align?: 'center' | 'end'; disabled?: boolean; portal?: boolean; openOnClick?: boolean; onlyWhenClipped?: boolean; placeAgainst?: RefObject<HTMLElement | null> | undefined; children: ReactElement<AnchorProps> }) {
  const id = useId()
  const [pinned, setPinned] = useState(false)
  const anchor = useRef<HTMLElement | null>(null)
  // React 18 keeps the element's ref outside props; forward it so wrapping an
  // anchor in Tooltip never silently severs the owner's ref.
  const childRef = (children as ReactElement<AnchorProps> & { ref?: Ref<HTMLElement> }).ref
  const mergedRef = useCallback((el: HTMLElement | null) => {
    anchor.current = el
    if (typeof childRef === 'function') childRef(el)
    else if (childRef != null) (childRef as MutableRefObject<HTMLElement | null>).current = el
  }, [childRef])
  const [pos, setPos] = useState<DOMRect | null>(null)
  const bubble = useRef<HTMLSpanElement | null>(null)
  // A resolver's answer for this showing: read once when the bubble is about to show (so an empty answer can keep it
  // down), and again only if the owner hands over a different resolver while it is up.
  const resolved = useRef<{ source: () => string; text: string } | null>(null)
  const resolve = (source: () => string): string => {
    if (resolved.current?.source !== source) resolved.current = { source, text: source() }
    return resolved.current.text
  }
  const resolvedLabel = pos === null
    ? null
    : typeof label === 'function' ? resolve(label) : label
  const showTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Hover and focus are independent triggers: the bubble hides only after
  // BOTH clear (hovering away from a focused anchor must not drop it).
  const triggers = useRef({ hover: false, focus: false })

  // A nested tooltip's bubble owns the pointer position, so this tooltip
  // withdraws its own while a descendant shows one; the state below is set by
  // the descendants this tooltip wraps. Announcing on every visibility change
  // covers hide, disable, and unmount; show() also announces synchronously so
  // a nested pair shown in one commit never paints both bubbles.
  const suppressAncestors = useContext(TooltipSuppression)
  const [suppressed, setSuppressed] = useState(false)
  const announce = useCallback((active: boolean) => { suppressAncestors?.(active) }, [suppressAncestors])
  const visible = pos !== null && !disabled
  // ResizeObserver supplies the laid-out border box; fitting never reads
  // geometry after a position write or needs a React commit to flip sides.
  useEffect(() => {
    const el = bubble.current
    if (pos === null || !visible || suppressed || el === null) return
    let size: ResizeObserverSize | undefined
    let anchorRect = pos
    const { gap, sideGap } = themeTiming()
    const fit = () => {
      if (size === undefined) return
      const placement = placeTooltip({
        anchor: anchorRect, width: size.inlineSize, height: size.blockSize,
        viewportWidth: window.innerWidth, viewportHeight: window.innerHeight, side, align, gap, sideGap,
      })
      const horizontal = placement.side === 'right' || placement.side === 'left'
      const offsetX = horizontal ? 0 : align === 'end' ? placement.width : placement.width / 2
      const offsetY = horizontal ? placement.height / 2 : placement.side === 'top' ? placement.height : 0
      el.style.left = `${placement.left + offsetX}px`
      el.style.top = `${placement.top + offsetY}px`
      el.dataset.side = placement.side
      el.style.visibility = 'visible'
    }
    const onResize = () => {
      const target = placeAgainst?.current ?? anchor.current
      if (target !== null) anchorRect = target.getBoundingClientRect()
      fit()
    }
    const observer = new ResizeObserver((entries) => {
      size = entries[0]?.borderBoxSize[0]
      fit()
    })
    observer.observe(el, { box: 'border-box' })
    window.addEventListener('resize', onResize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }, [align, placeAgainst, pos, side, suppressed, visible])
  useEffect(() => {
    announce(visible)
    return () => { announce(false) }
  }, [announce, visible])
  useEffect(() => {
    if (!visible) return
    shared.open += 1
    return () => {
      shared.open -= 1
      shared.lastHidden = performance.now()
    }
  }, [visible])

  // Disabling mid-hover (e.g. clicking a rail control expands the sidebar)
  // must drop an already-visible bubble: no mouseleave fires.
  const cancelShow = useCallback(() => {
    if (showTimer.current === null) return
    clearTimeout(showTimer.current)
    showTimer.current = null
  }, [])
  useEffect(() => {
    if (pinned && (disabled || !openOnClick)) setPinned(false)
    if (disabled) {
      cancelShow()
      triggers.current = { hover: false, focus: false }
      setPos(null)
    }
    return cancelShow
  }, [cancelShow, disabled, openOnClick, pinned])

  const show = (pin = false) => {
    if (disabled) return
    const el = anchor.current
    /* v8 ignore next -- the ref is attached by event time: events fire on the cloned anchor. */
    if (el === null) return
    if (onlyWhenClipped && !clipped(el)) return
    resolved.current = null
    // A resolver with nothing to say this time, and no keys, raises no empty bubble.
    if (typeof label === 'function' && resolve(label) === '' && !shortcutKeys?.length) return
    setPos((placeAgainst?.current ?? el).getBoundingClientRect())
    announce(true)
    if (pin) setPinned(true)
  }
  const showAfterDelay = (trigger: 'hover' | 'focus') => {
    cancelShow()
    const { delay: hoverDelay, skipDelay } = themeTiming()
    const sinceHidden = performance.now() - shared.lastHidden
    const skipping = shared.open > 0 || (sinceHidden >= 0 && sinceHidden < skipDelay)
    const delay = trigger === 'focus' || skipping ? 0 : hoverDelay
    if (delay <= 0) {
      show()
      return
    }
    showTimer.current = setTimeout(() => {
      showTimer.current = null
      show()
    }, delay)
  }
  const withdraw = useCallback(() => {
    setPinned(false)
    setPos(null)
    announce(false)
  }, [announce])
  const hide = () => {
    cancelShow()
    if (!triggers.current.hover && !triggers.current.focus && !pinned) withdraw()
  }
  const dismiss = useCallback(() => {
    cancelShow()
    triggers.current = { hover: false, focus: false }
    withdraw()
  }, [cancelShow, withdraw])
  useDismissOnOutsidePointer(anchor, openOnClick && visible, dismiss, bubble)
  useEffect(() => {
    if (!openOnClick || !visible) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' && event.key !== 'Tab') return
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation() }
      dismiss()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => { document.removeEventListener('keydown', onKeyDown, true) }
  }, [dismiss, openOnClick, visible])

  const content = visible && !suppressed && (
    <span
      ref={bubble}
      id={openOnClick ? id : undefined}
      className={css.bubble}
      data-side={side}
      data-portal={portal || undefined}
      data-pinned={pinned || undefined}
      data-align={align}
      data-has-shortcut={shortcutKeys?.length ? true : undefined}
      style={{ left: pos.left, top: pos.top, visibility: 'hidden' }}
      role="tooltip"
      aria-label={shortcutKeys?.length ? [resolvedLabel, shortcutKeys.join(' ')].filter(Boolean).join(' ') : undefined}
    >
      {resolvedLabel && <span className={css.label}>{resolvedLabel}</span>}
      {shortcutKeys !== undefined && shortcutKeys.length > 0 && <ShortcutKeys keys={shortcutKeys} variant="tooltip" />}
    </span>
  )

  return (
    <TooltipSuppression.Provider value={setSuppressed}>
      {cloneElement(children, {
        ref: mergedRef,
        'aria-describedby': openOnClick && visible
          ? [children.props['aria-describedby'], id].filter(Boolean).join(' ')
          : children.props['aria-describedby'],
        onPointerEnter: (e) => {
          children.props.onPointerEnter?.(e)
          if (e.pointerType === 'touch') return
          // iOS can emit mouse entry when a tapped control replaces its icon.
          if (e.pointerType === 'mouse' && !window.matchMedia('(any-hover: hover)').matches) return
          triggers.current.hover = true
          showAfterDelay('hover')
        },
        onPointerLeave: (e) => {
          children.props.onPointerLeave?.(e)
          triggers.current.hover = false
          cancelShow()
          if (!pinned) withdraw()
        },
        onPointerDown: (e) => {
          children.props.onPointerDown?.(e)
          if (e.pointerType === 'touch' && !pinned) dismiss()
        },
        // Activating an ordinary action dismisses the bubble: it often changes
        // what the anchor now does (pin → unpin), and the click leaves the
        // anchor focused, which would otherwise pin the relabelled bubble up.
        onClick: (e) => {
          children.props.onClick?.(e)
          triggers.current.focus = false
          cancelShow()
          if (openOnClick && !disabled && !pinned) show(true)
          else withdraw()
        },
        onFocus: (e) => {
          children.props.onFocus?.(e)
          if (pointerModality()) return
          triggers.current.focus = true
          showAfterDelay('focus')
        },
        onBlur: (e) => { children.props.onBlur?.(e); triggers.current.focus = false; hide() },
      })}
      {portal ? (content !== false && createPortal(content, document.body)) : content}
    </TooltipSuppression.Provider>
  )
}
