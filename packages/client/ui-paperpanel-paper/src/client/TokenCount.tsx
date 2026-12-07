/**
 * Tokens where the review screens used to show money (owner 11-17; Max 182ee2fa): one total, 「8,412 token」 under ten
 * thousand, 「12.4 万 token」 above (12.4K / 1.2M tokens in English); hovering shows input, output and the cached part.
 */
import type { ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import { uiLanguage } from './papers-bridge.ts'
import type { TokenUse } from './review-bridge.ts'
import css from './TokenCount.module.css'

type T = PropsLocale<'paperpanelPaper'>['t']

/** The sum of several uses (a cross review's reviewers and AC, a revise round's tasks). */
export function addTokens(uses: readonly (TokenUse | undefined)[]): TokenUse | undefined {
  const known = uses.filter((use): use is TokenUse => use !== undefined)
  if (known.length === 0) return undefined
  return known.reduce((sum, use) => ({ input: sum.input + use.input, output: sum.output + use.output, cached: sum.cached + use.cached }))
}

/**
 * A token count as the screens write it, without the unit.
 * @param value - tokens.
 * @param t - localized unit formats.
 * @param zh - Chinese (万) or English (K / M).
 * @returns 「8,412」, 「12.4 万」, 「12.4K」, 「1.2M」.
 */
export function tokenFigure(value: number, t: T, zh: boolean = uiLanguage() === 'zh'): string {
  const n = Math.max(0, Math.round(value))
  const tenth = (x: number): string => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/u, '')
  if (n < 10_000) return n.toLocaleString('en-US')
  if (zh) return n < 100_000_000 ? t('tokens.short', { n: tenth(n / 10_000) }) : t('tokens.large', { n: tenth(n / 100_000_000) })
  return n < 1_000_000 ? t('tokens.short', { n: tenth(n / 1_000) }) : t('tokens.large', { n: tenth(n / 1_000_000) })
}

const ENGLISH_PLURAL = new Intl.PluralRules('en-US')

/** 「12.4 万 token」 / 「12.4K tokens」 (「1 token」 in English by the plural rules, Max 68212d6a; Chinese has no plural, Cindy df201be4). */
export function tokenText(value: number, t: T, zh: boolean = uiLanguage() === 'zh'): string {
  const unit = zh || ENGLISH_PLURAL.select(Math.round(value)) === 'one' ? 'token' : 'tokens'
  return t('tokens.count', { n: tokenFigure(value, t, zh), unit })
}

/**
 * One run's tokens, with its breakdown on hover.
 * @param props - the tokens.
 * @returns the count.
 */
export function TokenCount({ use, t }: { readonly use: TokenUse; readonly t: T }): ReactNode {
  const zh = uiLanguage() === 'zh'
  const label = [
    t('tokens.input', { n: tokenFigure(use.input, t, zh) }),
    t('tokens.output', { n: tokenFigure(use.output, t, zh) }),
    t('tokens.cached', { n: tokenFigure(use.cached, t, zh) }),
  ].join('\n')
  return (
    <Tooltip label={label} side="bottom" portal>
      <span className={css.count} data-pp-tokens tabIndex={0}>{tokenText(use.input + use.output, t, zh)}</span>
    </Tooltip>
  )
}
