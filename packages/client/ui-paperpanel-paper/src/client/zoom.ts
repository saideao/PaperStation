/**
 * Reading-view zoom (Max 40f14a23): the steps of the − / + buttons and ⌘+ / ⌘−, the fit modes, a pinch's smooth
 * change, and each paper's last zoom kept in localStorage. Percentages are of the 100% page (96 CSS px per inch).
 */

/** CSS pixels per PDF point at 100%. */
export const PAGE_SCALE = 96 / 72

/** The − / + steps and the menu's list. */
export const ZOOM_STEPS = [50, 67, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300] as const

/** The least and most a pinch or a fit can reach. */
export const ZOOM_MIN = 25
export const ZOOM_MAX = 400

/** The default fit-width never goes past this, so a big screen does not blow the text up. */
const AUTO_MAX = 125

/** `auto`: fit width up to 125% (the default) · `fit-width` · `fit-page` · a fixed percent. */
export type ZoomMode = 'auto' | 'fit-width' | 'fit-page' | number

/** Size in CSS pixels or in PDF points. */
export interface Size { readonly width: number; readonly height: number }

const clamp = (value: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value))

/**
 * The percent a mode comes to.
 * @param mode - the zoom mode.
 * @param room - the space the pages have, in CSS pixels (the scroller less its padding).
 * @param page - the widest page, in PDF points.
 * @returns the percent, within 25–400.
 */
export function zoomPercent(mode: ZoomMode, room: Size, page: Size): number {
  if (typeof mode === 'number') return clamp(mode)
  if (page.width <= 0 || page.height <= 0 || room.width <= 0) return 100
  const width = room.width / (page.width * PAGE_SCALE) * 100
  if (mode === 'fit-width') return clamp(width)
  if (mode === 'auto') return clamp(Math.min(width, AUTO_MAX))
  const height = room.height > 0 ? room.height / (page.height * PAGE_SCALE) * 100 : width
  return clamp(Math.min(width, height))
}

/**
 * The next step up or down from a percent (one in between goes to its neighbour, not past it).
 * @param percent - the current percent.
 * @param direction - 1 up, -1 down.
 * @returns the step, or the percent itself at either end.
 */
export function stepZoom(percent: number, direction: 1 | -1): number {
  const top = ZOOM_STEPS[ZOOM_STEPS.length - 1] ?? percent
  if (direction === 1) return ZOOM_STEPS.find(step => step > percent + 0.5) ?? Math.max(percent, top)
  return [...ZOOM_STEPS].reverse().find(step => step < percent - 0.5) ?? Math.min(percent, ZOOM_STEPS[0])
}

/**
 * A pinch's wheel event (ctrlKey + deltaY): smooth, proportional, within 25–400.
 * @param percent - the current percent.
 * @param deltaY - the wheel delta (negative spreads the fingers).
 * @returns the new percent.
 */
export function pinchZoom(percent: number, deltaY: number): number {
  return clamp(percent * Math.exp(-deltaY / 100))
}

const KEY = 'pp-reading-zoom:'

/** @param folder - paper folder. @returns its last zoom, or `auto`. */
export function readZoom(folder: string): ZoomMode {
  try {
    const value = localStorage.getItem(KEY + folder)
    if (value === 'fit-width' || value === 'fit-page' || value === 'auto') return value
    const percent = Number(value)
    return value !== null && Number.isFinite(percent) ? clamp(percent) : 'auto'
  } catch { return 'auto' }
}

/** @param folder - paper folder. @param mode - its zoom now. */
export function writeZoom(folder: string, mode: ZoomMode): void {
  try { localStorage.setItem(KEY + folder, String(typeof mode === 'number' ? Math.round(mode) : mode)) } catch { /* storage full or off */ }
}
