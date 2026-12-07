/** Small formatting helpers for the native Agent panel. */
import { durationParts, type TurnEndLabels } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'

type T = TranslateNS<'paperpanelNativeAgents'>

/**
 * The last path segment (a folder's name).
 * @param path - a POSIX or Windows path.
 * @returns its name.
 */
export function baseName(path: string): string {
  const parts = path.split(/[\\/]+/u).filter(part => part !== '')
  return parts.at(-1) ?? path
}

/** Tokens as people read them: 41000 → 41k, 2300 → 2.3k, 900 → 900 (the shared end-of-turn count). */
export { compactCount as shortCount } from '@deepseek-ai/dsh-client-ui-primitives'

/**
 * A duration in the panel's words, written as the end of a turn writes it: 「48 秒」「1 分 5 秒」 / 48s, 1m 5s.
 * @param ms - milliseconds.
 * @param t - the panel's dictionary.
 * @returns the text.
 */
export function duration(ms: number, t: T): string {
  return durationParts(ms, durationUnits(t)).map(part => part.text).join('')
}

/**
 * The panel's duration units with their spacing, for the shared formatter.
 * @param t - the panel's dictionary.
 * @returns the units.
 */
export function durationUnits(t: T): TurnEndLabels['units'] {
  return { hour: t('turn.hourUnit'), minute: t('turn.minuteUnit'), second: t('turn.secondUnit') }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * When something last happened, as the design writes it: 刚刚 / 2 小时前 / 昨天 / 11 月 18 日.
 * @param at - epoch ms.
 * @param now - epoch ms of now.
 * @param t - the panel's dictionary.
 * @returns the text.
 */
export function relativeTime(at: number, now: number, t: T): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return t('time.justNow')
  if (minutes < 60) return t('time.minutes', { n: minutes })
  const day = new Date(now)
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  if (at >= start) return t('time.hours', { n: Math.floor(minutes / 60) })
  if (at >= start - 86_400_000) return t('time.yesterday')
  const date = new Date(at)
  return t('time.date', { m: date.getMonth() + 1, d: date.getDate(), mon: MONTHS[date.getMonth()] ?? '' })
}

/**
 * A credit multiplier as a vendor writes it in a model's name or description: 「x0.29 credits」「×1.5 credits」「0.5x credit」.
 * The number is kept as the vendor wrote it; only the wording around it changes.
 */
const CREDIT_MULTIPLIER = /(?<![\p{L}\p{N}])(?:[x×]\s?(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s?[x×])\s*credits?(?![\p{L}\p{N}])/giu

/**
 * Text an agent reports in its own words (a model's name or description), with the parts we know written in the
 * interface's language (#底座:#69, owner 12-04): 「x0.29 credits」 → 「0.29 倍积分」 / 「0.29× credits」. Everything
 * else stays the vendor's wording; the multiplier does not break across lines. Every place that shows provider
 * wording for a setting goes through here (`choiceText`, `configurationGroupName`).
 * @param text - the vendor's text.
 * @param t - the panel's dictionary.
 * @returns the text to show.
 */
export function vendorText(text: string, t: T): string {
  return text.replace(CREDIT_MULTIPLIER, (_match, before: string | undefined, after: string | undefined) =>
    unbroken(t('vendor.creditMultiplier', { n: before ?? after ?? '' })))
}

/** Kept on one line where it wraps (「0.29 倍」 and 「积分」 split apart otherwise): word joiners, no-break spaces. */
function unbroken(text: string): string {
  return Array.from(new Intl.Segmenter().segment(text), part => part.segment === ' ' ? '\u00a0' : part.segment).join('\u2060')
}
