/**
 * The cross review's parts of the board (Max cross-review-v2 4): whether reviewers agree (共识 / 有分歧 / 只有 1 位提),
 * who raised a comment, and, in its details after 修改思路, what each reviewer said (their level and words; for one
 * who did not raise it, whether they read that part), 「另见」 for the other places merged into it, and the AC's ruling.
 */
import { useRef, useState, type ReactNode } from 'react'
import { MenuSurface, useDismissOnOutsidePointer } from '@deepseek-ai/dsh-client-ui-primitives'
import clsx from 'clsx'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { CrossReviewerInfo, ReviewIssue } from './papers-bridge.ts'
import { LevelDot } from './CommentBody.tsx'
import { AvatarStack, ReviewerAvatar } from './reviewers.tsx'
import css from './CrossBoard.module.css'

/** How a merged comment stands: everyone agreed, they disagreed, or one reviewer raised it. */
export type Agreement = 'all' | 'split' | 'single'

/** @returns the agreement of a comment, or undefined outside a cross review. */
export function agreementOf(comment: ReviewIssue): Agreement | undefined {
  switch (comment.consensus) {
    // partial: several raised it and agree, though not everyone who read that part did (Kai's consensusOf) — agreement.
    case 'consensus':
    case 'partial': return 'all'
    case 'disputed': return 'split'
    case 'single': return 'single'
    default: return comment.cross_sources === undefined ? undefined : comment.cross_sources.length > 1 ? 'all' : 'single'
  }
}

/** @returns the reviewers who raised a comment, in panel order. */
export function raisersOf(comment: ReviewIssue): number[] {
  return [...new Set((comment.cross_sources ?? []).map(source => source.reviewer))].sort((a, b) => a - b)
}

/**
 * 「3 位都提了」 (green) or 「有分歧」 (amber) after a title; nothing for a single reviewer's comment.
 * @param props - the comment.
 * @returns the tag.
 */
export function AgreementTag({ comment, t }: { readonly comment: ReviewIssue } & PropsLocale<'paperpanelPaper'>): ReactNode {
  const agreement = agreementOf(comment)
  if (agreement === 'all') {
    const n = raisersOf(comment).length
    return <span className={clsx(css.tag, css.tagAll)}>{comment.consensus === 'partial' ? t('cross.some', { n }) : t('cross.all', { n })}</span>
  }
  if (agreement === 'split') return <span className={clsx(css.tag, css.tagSplit)}>{t('cross.split')}</span>
  return null
}

/**
 * Who raised a comment, as avatars.
 * @param props - the comment.
 * @returns the avatars, or nothing outside a cross review.
 */
export function Raisers({ comment, small = false, max = 4, t }: {
  readonly comment: ReviewIssue
  readonly small?: boolean
  readonly max?: number
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const raisers = raisersOf(comment)
  if (raisers.length === 0) return null
  return <AvatarStack indexes={raisers} max={max} small={small}
    label={t('cross.raisedBy', { names: raisers.map(n => t('team.reviewer', { n })).join(t('team.listSeparator')) })} />
}

/**
 * 「· 另见 §4.1 · 第 3 段、附录 A」: the other places merged into this comment.
 * @param props - the comment.
 * @returns the grey text, or nothing.
 */
export function SeeAlso({ comment, t }: { readonly comment: ReviewIssue } & PropsLocale<'paperpanelPaper'>): ReactNode {
  const places = (comment.cross_sources ?? []).slice(1).map(source => source.location_hint)
    .filter((place): place is string => place !== undefined && place !== '' && place !== comment.location_hint)
  const unique = [...new Set(places)]
  if (unique.length === 0) return null
  return <span className={css.seeAlso}>{t('crossBoard.seeAlso', { places: unique.join(t('team.listSeparator')) })}</span>
}

/**
 * 各审稿人怎么说 and the AC's ruling, after 修改思路 in a comment's details.
 * @param props - the comment.
 * @returns the blocks, or nothing outside a cross review.
 */
export function CrossDetail({ comment, t }: { readonly comment: ReviewIssue } & PropsLocale<'paperpanelPaper'>): ReactNode {
  const sources = comment.cross_sources ?? []
  const missing = comment.not_raised ?? []
  if (sources.length === 0 && missing.length === 0 && comment.ac_ruling === undefined) return null
  const rows = [
    ...sources.map(source => ({ reviewer: source.reviewer, source })),
    ...missing.map(item => ({ reviewer: item.reviewer, read: item.read })),
  ].sort((a, b) => a.reviewer - b.reviewer)
  // A reviewer can stand behind several merged places: their first one speaks for them.
  const unique = rows.filter((row, at) => rows.findIndex(other => other.reviewer === row.reviewer) === at)
  return (
    <>
      {unique.length > 0 && (
        <section className={css.block}>
          <p className={css.blockTitle}>{t('crossBoard.said')}</p>
          <ul className={css.said}>
            {unique.map(row => (
              <li key={row.reviewer} className={css.saidRow}>
                <ReviewerAvatar index={row.reviewer} small label={t('team.reviewer', { n: row.reviewer })} />
                {'source' in row && row.source !== undefined
                  ? <Said source={row.source} t={t} />
                  : <span className={css.notRaised}>{'read' in row && row.read === true ? t('crossBoard.readNotRaised') : t('crossBoard.notRead')}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {comment.ac_ruling !== undefined && (
        <section className={clsx(css.block, css.ruling)}>
          <p className={css.rulingTitle}>
            <ReviewerAvatar index="ac" small />
            {t('crossBoard.ruling', { level: comment.ac_ruling.severity })}
          </p>
          <p className={css.rulingText}>{comment.ac_ruling.reason}</p>
        </section>
      )}
    </>
  )
}

function Said({ source, t }: {
  readonly source: NonNullable<ReviewIssue['cross_sources']>[number]
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [open, setOpen] = useState(false)
  const why = source.why ?? ''
  return (
    <span className={css.saidBody}>
      <span className={css.saidHead}>
        <span className={css.level}><LevelDot level={source.severity} />{source.severity}</span>
        <span className={css.saidTitle}>{source.title}</span>
      </span>
      {why !== '' && (
        <span className={clsx(css.saidWhy, !open && css.saidWhyShort)}>
          {why}
        </span>
      )}
      {why.length > 60 && (
        <button type="button" className={css.more} onClick={() => { setOpen(value => !value) }}>
          {open ? t('overview.collapse') : t('crossBoard.expand')}
        </button>
      )}
    </span>
  )
}

const FOCUSES = new Set(['general', 'methods', 'domain', 'writing'])

/**
 * 「(2) 正在看审稿人 2 的原稿 · Kimi K3 · 侧重方法 · 提了 7 条」 with 「回到合并结果 ×」 (Max cross-review-v2 5).
 * @param props - the reviewer, what the overview knows of them, and the way back.
 * @returns the light bar over the board.
 */
export function ReviewerBanner({ index, info, count, labelOf, onBack, others, onSwitch, t }: {
  readonly index: number
  readonly info: CrossReviewerInfo | undefined
  readonly count: number
  readonly labelOf?: ((provider: string, model: string) => string) | undefined
  readonly onBack: () => void
  /**
   * No merge to go back to (the AC stopped): 「看其他审稿人 ▾」 switches to another reviewer instead of
   * 回到合并结果 (Max aba4b0b0).
   */
  readonly others?: readonly number[] | undefined
  readonly onSwitch?: ((reviewer: number) => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLSpanElement>(null)
  useDismissOnOutsidePointer(root, open, setOpen)
  const parts = [t('crossBoard.viewing', { n: index })]
  if (info !== undefined) {
    parts.push(labelOf === undefined ? info.model : labelOf(info.provider, info.model))
    if (FOCUSES.has(info.focus)) parts.push(t('crossBoard.focus', { focus: t(`focus.${info.focus as 'general'}`) }))
  }
  parts.push(t('crossOverview.raised', { n: count }))
  return (
    <div className={css.banner} role="status">
      <ReviewerAvatar index={index} small />
      <span className={css.bannerText}>{parts.join(' · ')}</span>
      {others !== undefined && onSwitch !== undefined
        ? (
          <span ref={root} className={css.switchAnchor}
            onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false) } }}>
            <button type="button" className={css.bannerBack} aria-haspopup="menu" aria-expanded={open} disabled={others.length === 0}
              onClick={() => { setOpen(value => !value) }}>
              {t('crossBoard.others')}
              <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
                strokeLinejoin="round" aria-hidden="true"><path d="m3 4.5 3 3 3-3" /></svg>
            </button>
            {open && (
              <MenuSurface compact role="menu" className={css.switchMenu}>
                {others.map(other => (
                  <button key={other} type="button" role="menuitem" className={css.switchItem}
                    onClick={() => { setOpen(false); onSwitch(other) }}>
                    <ReviewerAvatar index={other} small />
                    {t('team.reviewer', { n: other })}
                  </button>
                ))}
              </MenuSurface>
            )}
          </span>
        )
        : (
          <button type="button" className={css.bannerBack} onClick={onBack}>
            {t('crossBoard.back')}
            <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
              aria-hidden="true"><path d="m3 3 6 6M9 3 3 9" /></svg>
          </button>
        )}
    </div>
  )
}

function removedName(reason: string, t: PropsLocale<'paperpanelPaper'>['t']): string {
  switch (reason) {
    case 'duplicate': return t('crossBoard.removed.duplicate')
    case 'unfounded': return t('crossBoard.removed.unfounded')
    case 'not_worth': return t('crossBoard.removed.not_worth')
    default: return reason
  }
}

/**
 * Where a reviewer's own comment went: 「→ 合并进『样本量前后不一致』」, 「→ AC 定为 P1」, 「→ 自查时删掉 · 重复」.
 * @param props - the comment and the merged comments (for the title it went into).
 * @returns the grey line, or nothing.
 */
export function Fate({ comment, merged, t }: {
  readonly comment: ReviewIssue
  readonly merged: readonly ReviewIssue[] | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  const fate = comment.fate
  if (fate === undefined) return null
  const into = fate.merged_into === undefined ? undefined : merged?.find(item => item.id === fate.merged_into)
  const text = fate.removed_reason !== undefined ? t('crossBoard.fateRemoved', { reason: removedName(fate.removed_reason, t) })
    : into !== undefined && into.title !== comment.title ? t('crossBoard.fateMerged', { title: into.title })
      : fate.ac_severity !== undefined && fate.ac_severity !== comment.severity ? t('crossBoard.fateLevel', { level: fate.ac_severity })
        : undefined
  return text === undefined ? null : <span className={css.fate}>{text}</span>
}

/**
 * The bar under a reviewer's own comment: 问助手 and 在合并结果里看 — no fixing on the original, so it never fights
 * the merged comment's fix.
 * @param props - the two actions.
 * @returns the bar's buttons.
 */
export function OwnActions({ onAsk, onBackToMerge, t }: {
  readonly onAsk: (() => void) | undefined
  /** Absent while there is no merge yet (the AC stopped): only 问助手 (Max aba4b0b0). */
  readonly onBackToMerge: (() => void) | undefined
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  return (
    <div className={css.ownActions}>
      <span className={css.spacer} />
      {onAsk !== undefined && <button type="button" className={css.outline} onClick={onAsk}>{t('board.action.ask')}</button>}
      {onBackToMerge !== undefined && <button type="button" className={css.outline} onClick={onBackToMerge}>{t('crossBoard.inMerge')}</button>}
    </div>
  )
}
