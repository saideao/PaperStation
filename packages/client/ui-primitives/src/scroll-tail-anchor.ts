/** Whether a reader within the common follow threshold should stay near the tail. */
export function isWithinScrollEnd(distance: number): boolean {
  return Math.abs(distance) < 48
}

/** Test the reader's position against the current scroll range. */
export function isNearScrollEnd(scrollport: HTMLElement): boolean {
  return isWithinScrollEnd(Math.max(0, scrollport.scrollHeight - scrollport.clientHeight) - scrollport.scrollTop)
}

/** Read the space reserved after the content. */
export function scrollTailRoom(spacer: HTMLElement | null): number {
  return spacer === null ? 0 : Number.parseFloat(spacer.style.height) || 0
}

/** Size the space reserved after the content, leaving the control outside accessibility navigation. */
export function setScrollTailRoom(spacer: HTMLElement | null, height: number): void {
  if (spacer === null) return
  const next = height <= 0 ? '' : `${Math.ceil(height)}px`
  if (spacer.style.height !== next) spacer.style.height = next
}

/** Keeps a settled tail through content replacements. Each scroller owns its reader intent and positioning. */
export class ScrollTailAnchor {
  private position: { top: number; width: number; height: number } | null = null

  /** Record the actual landing after the caller follows successfully. */
  record(scrollport: HTMLElement): void {
    const { scrollTop: top, scrollHeight, clientHeight: height, clientWidth: width } = scrollport
    const floor = Math.max(0, scrollHeight - height)
    this.position = Math.abs(top - floor) <= 0.5 ? { top, width, height } : null
  }

  /** Forget a prior landing after reader navigation or a change of scrollport. */
  clear(): void { this.position = null }

  /**
   * Reserve space before following when a content replacement would clamp the settled tail backwards.
   * Call only while the reader follows. After it succeeds, restore the tail immediately.
   * @param scrollport - The scroll container.
   * @param spacer - The space after the transcript.
   * @param options - Allow a composer resize to use the same anchor when the scrollport height changed.
   * @returns Whether the reservation grew.
   */
  reserve(scrollport: HTMLElement, spacer: HTMLElement, options?: { allowHeightChange?: boolean }): boolean {
    const previous = this.position
    if (previous === null) return false
    const { scrollTop: top, scrollHeight, clientHeight: height, clientWidth: width } = scrollport
    const floor = Math.max(0, scrollHeight - height)
    const lost = previous.top - floor
    if (lost <= 0.5 || top < floor - 0.5 || previous.width !== width) return false
    if (previous.height !== height && options?.allowHeightChange !== true) return false
    const room = scrollTailRoom(spacer)
    // At least half the viewport remains available for real content.
    const reserved = Math.max(room, Math.min(room + lost, height / 2))
    if (reserved === room) return false
    setScrollTailRoom(spacer, reserved)
    return true
  }

  /** Let content growth or a settled reader move give back room without clamping the current position. */
  reclaim(scrollport: HTMLElement, spacer: HTMLElement): void {
    const room = scrollTailRoom(spacer)
    if (room === 0) return
    const floorWithoutRoom = Math.max(0, scrollport.scrollHeight - scrollport.clientHeight) - room
    setScrollTailRoom(spacer, Math.min(room, Math.max(0, scrollport.scrollTop - floorWithoutRoom)))
  }
}
