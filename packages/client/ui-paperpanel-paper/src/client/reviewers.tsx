/**
 * Cross review's reviewers as the pages show them (Max cross-review-v2 1, ab9c7ba2): a round 22px avatar with the
 * reviewer's number on its fixed colour (the four colours repeat from the fifth, the number tells them apart), the AC
 * in ink with 「AC」, and a row of avatars 3px apart for who raised an issue (at most four, then 「+2」).
 */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { CSSProperties, ReactNode } from 'react'
import clsx from 'clsx'
import { isLocal, localModelName } from './local-agents.ts'
import css from './reviewers.module.css'

/** Area chair initials used in reviewer avatars. */
export const AREA_CHAIR_MARK = 'AC'

/**
 * A model's name for the author: its label from the review models, or (Max 4022f518) the id tidied when it is not
 * in the list — hyphens to spaces, each word capitalised (kimi-k3 → Kimi K3), never the bare lower-case id.
 * @returns the name.
 */
export function modelName(
  models: readonly { readonly provider: string; readonly model: string; readonly label: string }[],
  provider: string, model: string, t: TranslateNS<'paperpanelPaper'>,
): string {
  // A local agent's model names its agent: 「Claude Sonnet 5.5 · Claude Code」, 「Claude Code 默认模型」 (#23, Max v2).
  if (isLocal(provider)) {
    type Listed = { readonly provider: string; readonly model: string; readonly label: string; readonly providerName?: string }
    const own = (models as readonly Listed[])
      .filter(option => option.provider === provider)
    return localModelName(provider, model, t, own.find(option => option.model === model)?.label, own[0]?.providerName)
  }
  const found = models.find(option => option.provider === provider && option.model === model)
    ?? models.find(option => option.model === model)
  if (found !== undefined) return found.label
  const id = model.slice(model.lastIndexOf('/') + 1)
  return id.split(/[-_\s]+/u).filter(Boolean).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ') || model
}

/** @returns the theme colour of reviewer `index` (1-based): --pp-reviewer-1…4, repeating. */
export function reviewerColor(index: number): string {
  return `var(--pp-reviewer-${((Math.max(1, index) - 1) % 4) + 1})`
}

/**
 * One avatar.
 * @param props - the reviewer's number, or `ac` for the AC; `small` for the 16px one inside lines of text.
 * @returns the round avatar.
 */
export function ReviewerAvatar({ index, label, small = false, hollow = false }: {
  readonly index: number | 'ac'
  /** Accessible name (「审稿人 2」); the avatar is decorative without it. */
  readonly label?: string | undefined
  readonly small?: boolean
  /** 等待名额 (Max local-agent-v1 4): a ring in the reviewer's colour, not yet filled. */
  readonly hollow?: boolean
}): ReactNode {
  const ac = index === 'ac'
  const style = ac ? undefined : { '--pp-avatar-fill': reviewerColor(index) } as CSSProperties
  return (
    <span className={clsx(css.avatar, ac && css.ac, small && css.small, hollow && css.hollow)} style={style}
      role={label === undefined ? undefined : 'img'} aria-label={label} aria-hidden={label === undefined ? true : undefined}>
      {ac ? AREA_CHAIR_MARK : index}
    </span>
  )
}

/**
 * Who raised an issue: avatars 3px apart, at most `max`, then 「+n」.
 * @param props - the reviewers' numbers, the most to show, and the accessible label.
 * @returns the row.
 */
export function AvatarStack({ indexes, max = 4, label, small = false }: {
  readonly indexes: readonly number[]
  readonly max?: number
  readonly label?: string | undefined
  readonly small?: boolean
}): ReactNode {
  const shown = indexes.length > max ? indexes.slice(0, max - 1) : indexes
  const more = indexes.length - shown.length
  return (
    <span className={css.stack} role={label === undefined ? undefined : 'img'} aria-label={label}>
      {shown.map(index => <ReviewerAvatar key={index} index={index} small={small} />)}
      {more > 0 && <span className={clsx(css.more, small && css.moreSmall)} aria-hidden="true">{`+${more}`}</span>}
    </span>
  )
}
