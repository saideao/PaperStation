/**
 * PaperStation (Cindy aa653216, Max abb300b7): the three review tiers of a single review — 极速审 (express), 快审 (quick,
 * the default), 慢审 (deep) — their names, the last one chosen, and how long each takes (filled in once Kai has measured
 * them; until then the card says so).
 */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'

/** A review tier, as the Host's startReview takes it. */
export type ReviewTier = 'express' | 'quick' | 'deep'

/** The tiers in the order the dialog shows them. */
export const REVIEW_TIERS: readonly ReviewTier[] = ['express', 'quick', 'deep']

const TIER_KEY = 'pp-review-tier'

/** @returns the tier chosen last time, quick the first time. */
export function savedTier(): ReviewTier {
  const saved = globalThis.localStorage?.getItem(TIER_KEY)
  return saved === 'express' || saved === 'deep' || saved === 'quick' ? saved : 'quick'
}

/** @param tier - remembered for the next review. */
export function saveTier(tier: ReviewTier): void { globalThis.localStorage?.setItem(TIER_KEY, tier) }

/**
 * Minutes each tier takes, `[low, high]` (high for 慢审, which goes by length); undefined until measured (Kai's step
 * trials, #底座:#32).
 */
export const TIER_MINUTES: Readonly<Record<ReviewTier, readonly [number] | readonly [number, number] | undefined>> = {
  express: undefined, quick: undefined, deep: undefined,
}

type T = PropsLocale<'paperpanelPaper'>['t']

/** @returns the tier's name (极速审 / 快审 / 慢审). */
export const tierName = (t: T, tier: ReviewTier): string => t(`tier.${tier}`)

/** @returns the card's time line: 「约 N 分钟」, 「约 N–M 分钟，按篇幅」, or 「用时待实测」 until measured. */
export function tierTime(t: T, tier: ReviewTier): string {
  const minutes = TIER_MINUTES[tier]
  if (minutes === undefined) return t('tier.time.unknown')
  return minutes.length === 2 ? t('tier.time.range', { low: minutes[0], high: minutes[1] }) : t('tier.time.about', { n: minutes[0] })
}

/** @returns the tier a review was run at: its own, else 快审 for an old quick one; undefined when not known. */
export function reviewTier(review: { readonly tier?: ReviewTier; readonly quick_mode?: boolean }): ReviewTier | undefined {
  return review.tier ?? (review.quick_mode === true ? 'quick' : undefined)
}

/** 思考强度 ids with a name of our own (Max 89c60c52); xhigh and max are both 最高. Others keep the provider's name. */
const EFFORT_IDS = ['off', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
type KnownEffort = typeof EFFORT_IDS[number]
const isKnownEffort = (id: string): id is KnownEffort => (EFFORT_IDS as readonly string[]).includes(id)

/** @returns the effort's name: 不思考 / 最低 / 低 / 中 / 高 / 超高 / 最高 (Max, Cindy 258f00dd), else the provider's name, else the id. */
export function effortName(t: T, id: string, fallback?: string): string {
  return isKnownEffort(id) ? t(`thinking.${id}`) : fallback ?? id
}

const EFFORT_KEY = 'pp-review-effort'
type EffortModel = {
  readonly provider: string
  readonly model: string
  readonly efforts?: readonly { readonly id: string }[]
  readonly defaultEffort?: string
}
const effortKey = (model: EffortModel, tier: ReviewTier): string => `${model.provider}\u0000${model.model}\u0000${tier}`
const savedEfforts = (): Record<string, string> => {
  try {
    const value = JSON.parse(globalThis.localStorage?.getItem(EFFORT_KEY) ?? '{}') as unknown
    return value !== null && typeof value === 'object' ? value as Record<string, string> : {}
  } catch { return {} }
}

/**
 * Each tier's own level (Cindy 0c0b0eaa): 极速审 the model's lowest, 快审 its default, 慢审 one above its default (its
 * default when that is already the highest). The levels come lowest first.
 * @returns the level, or undefined for a model with no levels (or no default, for 快审 and 慢审).
 */
export function tierEffort(tier: ReviewTier, model: EffortModel): string | undefined {
  const levels = model.efforts ?? []
  if (levels.length === 0) return undefined
  if (tier === 'express') return levels[0]?.id
  const at = levels.findIndex(level => level.id === model.defaultEffort)
  if (tier === 'quick' || at < 0) return model.defaultEffort
  return levels[Math.min(at + 1, levels.length - 1)]?.id
}

/** A level and whether it is the tier's own rather than one the author chose. */
export interface StartEffort {
  readonly id: string | undefined
  readonly fromTier: boolean
}

/**
 * The level a review starts at (Max 60f9ba7f): the one the author chose for this model at this tier, if the model still
 * offers it; else the tier's own (`fromTier`, shown as 「（极速审默认）」).
 * @returns the level and whether it is the tier's own; undefined for a model with no levels.
 */
export function startEffort(model: EffortModel, tier: ReviewTier): StartEffort | undefined {
  if (model.efforts === undefined || model.efforts.length === 0) return undefined
  const saved = savedEfforts()[effortKey(model, tier)]
  return saved !== undefined && model.efforts.some(level => level.id === saved)
    ? { id: saved, fromTier: false } : { id: tierEffort(tier, model), fromTier: true }
}

/** @param effort - chosen by the author: kept for this model at this tier. */
export function saveEffort(model: EffortModel, tier: ReviewTier, effort: string): void {
  globalThis.localStorage?.setItem(EFFORT_KEY, JSON.stringify({ ...savedEfforts(), [effortKey(model, tier)]: effort }))
}

/**
 * The tier as a stopped or finished review is labelled: 「快审」, or 「快审 · 思考高」 when it ran at an effort other than
 * the model's default (the record only names an effort then).
 * @returns the label.
 */
export function tierLabel(t: T, review: {
  readonly tier?: ReviewTier
  readonly quick_mode?: boolean
  readonly reasoningEffort?: string
}): string {
  const name = tierName(t, reviewTier(review) ?? 'quick')
  return review.reasoningEffort === undefined ? name : `${name} · ${t('thinking.tag', { name: effortName(t, review.reasoningEffort) })}`
}
