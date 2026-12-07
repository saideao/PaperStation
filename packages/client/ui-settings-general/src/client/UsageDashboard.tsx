/**
 * PaperStation community edition (11-19; layout from Max brand/usage-v1): Settings → 用量, counted on this computer only.
 * From the top: the period switch (7 天 | 30 天 | 本月, 本月 first); four figures (调用次数, 输入, 缓存命中, 输出 token);
 * a bar per day (token, hand-drawn SVG); a table per model; the latest calls. No money: the user's model provider bills
 * them, and the app keeps no ledger of it.
 */
import type { PropsLocale, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { useEffect, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { modelName, rangeDays, statsFromCalls, type UsageCall, type UsageDay, type UsageRange, type UsageStats, type UsageTurn } from './usage-stats.ts'
import css from './UsageDashboard.module.css'
import { isChinese } from './pp-language.ts'

type Result<T> = { ok: true; value: T } | { ok: false; reason: string }
/** The desktop bridge to the local record (`window.paperpanelUsage`): the calls of a period, newest last. */
interface UsageBridge {
  calls(range: UsageRange): Promise<Result<{ calls: readonly UsageCall[] }>>
  /** 本机 Agent's turns (Otto 4.1 `usageCliTurns`; absent in older builds). */
  turns?(range: UsageRange): Promise<Result<{ turns: readonly UsageTurn[] }>>
}

/** The local agents' turns from the bridge (a test copy's stand-in when one is set). */
async function readTurns(b: UsageBridge, range: UsageRange): Promise<readonly UsageTurn[]> {
  const fake = (globalThis as { __ppLocalAgentsFake?: { turnUsage?: readonly UsageTurn[] } }).__ppLocalAgentsFake?.turnUsage
  if (fake !== undefined) return fake
  if (b.turns === undefined) return []
  try {
    const reply = await b.turns(range)
    return reply.ok ? reply.value.turns : []
  } catch {
    return []
  }
}

const bridge = (): UsageBridge | undefined => (globalThis as { paperpanelUsage?: UsageBridge }).paperpanelUsage

const ranges = (t: TranslateNS<'settings'>): readonly { id: UsageRange; label: string }[] =>
  [{ id: '7d', label: t('usage.range.7d') }, { id: '30d', label: t('usage.range.30d') }, { id: 'month', label: t('usage.range.month') }]
const PAGE = 20

/** 「8,412」 under ten thousand, 「182.4 万」 above; in English 「182.4K」, 「1.8M」, 「1.2B」. */
function tokens(value: number, t: TranslateNS<'settings'>): string {
  const n = Math.max(0, Math.round(value))
  if (n < 10_000) return n.toLocaleString('en-US')
  if (isChinese()) {
    return n < 100_000_000
      ? t('usage.tokens.short', { value: (n / 10_000).toFixed(1) })
      : t('usage.tokens.large', { value: (n / 100_000_000).toFixed(1) })
  }
  if (n < 1_000_000) return t('usage.tokens.short', { value: (n / 1_000).toFixed(1) })
  if (n < 1_000_000_000) return t('usage.tokens.million', { value: (n / 1_000_000).toFixed(1) })
  return t('usage.tokens.large', { value: (n / 1_000_000_000).toFixed(1) })
}

const dateOf = (day: string): Date => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}
const shortDay = (day: string): string => { const date = dateOf(day); return `${date.getMonth() + 1}/${date.getDate()}` }
const longDay = (day: string, t: TranslateNS<'settings'>): string => {
  const date = dateOf(day)
  const month = isChinese() ? date.getMonth() + 1 : date.toLocaleDateString('en-US', { month: 'short' })
  return t('usage.date', { month, day: date.getDate() })
}

interface Loaded {
  readonly stats?: UsageStats | undefined
  /** The period's calls, newest first. */
  readonly calls?: readonly UsageCall[] | undefined
  readonly error?: 'desktop-only' | 'unreadable' | undefined
}

function useUsage(range: UsageRange): Loaded {
  const [state, setState] = useState<Loaded>({})
  useEffect(() => {
    const b = bridge()
    if (b === undefined) { setState({ error: 'desktop-only' }); return }
    let live = true
    setState(previous => ({ calls: previous.calls }))
    void Promise.all([b.calls(range), readTurns(b, range)]).then(([reply, turns]) => {
      if (!live) return
      if (!reply.ok) { setState({ error: 'unreadable' }); return }
      const list = [...reply.value.calls].sort((a, b) => Date.parse(b.t) - Date.parse(a.t))
      setState({ stats: statsFromCalls(list, range, new Date(), turns), calls: list })
    }, () => { if (live) setState({ error: 'unreadable' }) })
    return () => { live = false }
  }, [range])
  return state
}

/** A segmented switch (Max: 浮层色 for the chosen one). */
function Segmented<T extends string>({ options, value, onChange, label }: {
  readonly options: readonly { id: T; label: string }[]
  readonly value: T
  readonly onChange: (value: T) => void
  readonly label: string
}): ReactNode {
  return (
    <div className={css.segmented} role="radiogroup" aria-label={label}>
      {options.map(option => (
        <button key={option.id} type="button" role="radio" aria-checked={option.id === value}
          className={clsx(css.segment, option.id === value && css.segmentOn)} onClick={() => { onChange(option.id) }}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

function Figure({ label, value, note }: { readonly label: string; readonly value: string; readonly note?: string }): ReactNode {
  return (
    <div className={css.figure}>
      <p className={css.figureLabel}>{label}</p>
      <p className={css.figureValue}>{value}</p>
      {note !== undefined && <p className={css.figureNote}>{note}</p>}
    </div>
  )
}

/**
 * Settings → Usage.
 * @param props - localized settings copy.
 * @returns the page.
 */
export function UsageDashboard({ t }: PropsLocale<'settings'>): ReactNode {
  const [range, setRange] = useState<UsageRange>('month')
  const { stats, calls, error } = useUsage(range)
  const totals = stats?.totals
  // A local agent may report tokens without a call count: empty only when there is neither.
  const empty = totals !== undefined && totals.calls === 0 && totals.input_tokens === 0 && totals.output_tokens === 0
  const shown = (pick: (figures: NonNullable<typeof totals>) => number): string => (totals === undefined ? '…' : tokens(pick(totals), t))
  const errorText = error === 'desktop-only' ? t('usage.desktopOnly')
    : t('usage.unreadable')
  return (
    <div className={css.page}>
      <div className={css.head}>
        <h3 className={css.title}>{t('pp.nav.usage')}</h3>
        <Segmented options={ranges(t)} value={range} onChange={setRange} label={t('usage.period')} />
      </div>
      <p className={css.muted}>
        {t('usage.intro')}
      </p>
      {error !== undefined && stats === undefined ? <p className={css.muted}>{errorText}</p> : (
        <>
          <div className={css.figures}>
            <Figure label={t('usage.callCount')} value={totals === undefined ? '…' : totals.calls.toLocaleString('en-US')} />
            <Figure label={t('usage.input')} value={shown(t => t.input_tokens)} />
            <Figure label={t('usage.cached')} value={shown(t => t.cached_tokens)} note={t('usage.cachedNote')} />
            <Figure label={t('usage.output')} value={shown(t => t.output_tokens)} />
          </div>
          {empty ? <p className={css.empty}>{t('usage.empty')}</p> : stats !== undefined && (
            <>
              <DayChart t={t} days={stats.days.length > 0 ? stats.days : rangeDays(range).map(day => ({ day, calls: 0, input_tokens: 0,
                cached_tokens: 0, output_tokens: 0 }))} />
              <ModelTable t={t} stats={stats} />
              <RecentCalls t={t} calls={calls ?? []} />
            </>
          )}
        </>
      )}
    </div>
  )
}

const CHART = { width: 760, height: 190, left: 44, top: 8, bottom: 160 }

/** 按天: a bar per day, 160px of plot, output solid under input; hovering a bar shows that day. */
function DayChart({ days, t }: { readonly days: readonly UsageDay[] } & PropsLocale<'settings'>): ReactNode {
  const [hover, setHover] = useState<number>()
  const value = (day: UsageDay): number => day.input_tokens + day.output_tokens
  const max = Math.max(0, ...days.map(value))
  const plot = CHART.bottom - CHART.top
  const slot = (CHART.width - CHART.left) / Math.max(1, days.length)
  const bar = Math.max(2, Math.min(28, slot * 0.62))
  const x = (index: number): number => CHART.left + slot * index + (slot - bar) / 2
  const h = (amount: number): number => (max === 0 ? 0 : Math.max(2, (amount / max) * plot))
  const labelled = (index: number): boolean => {
    if (index === 0 || index === days.length - 1) return true
    const monday = dateOf(days[index]?.day ?? '').getDay() === 1
    // A Monday right next to the first or last label would overlap it.
    return monday && index > 1 && index < days.length - 2
  }
  const shown = hover === undefined ? undefined : days[hover]
  return (
    <section className={css.card}>
      <div className={css.cardHead}>
        <h4 className={css.cardTitle}>{t('usage.byDay')}</h4>
      </div>
      <div className={css.chart} onMouseLeave={() => { setHover(undefined) }}>
        <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} width="100%" role="img" aria-label={t('usage.chart')}>
          <line className={css.axis} x1={CHART.left - 4} y1={CHART.bottom} x2={CHART.width} y2={CHART.bottom} />
          <text className={css.tick} x={CHART.left - 10} y={CHART.top + 4} textAnchor="end">{max === 0 ? '' : tokens(max, t)}</text>
          <text className={css.tick} x={CHART.left - 10} y={CHART.bottom} textAnchor="end">0</text>
          {days.map((day, index) => {
            const quiet = value(day) === 0
            const output = h(day.output_tokens)
            const total = h(value(day))
            return (
              <g key={day.day} className={clsx(css.bar, hover === index && css.barOn)} onMouseEnter={() => { setHover(index) }}>
                <rect className={css.hit} x={CHART.left + slot * index} y={CHART.top} width={slot} height={plot} />
                {quiet ? <rect className={css.quiet} x={x(index)} y={CHART.bottom - 2} width={bar} height={2} /> : (
                  <>
                    {/* Output solid at the bottom, input lighter on top (Max). */}
                    <rect className={css.fillSoft} x={x(index)} y={CHART.bottom - total} width={bar}
                      height={Math.max(0, total - output)} rx={3} />
                    <rect className={css.fill} x={x(index)} y={CHART.bottom - output} width={bar} height={output} />
                  </>
                )}
                {labelled(index) && (
                  <text className={css.tick} x={x(index) + bar / 2} y={CHART.height - 12} textAnchor="middle">{shortDay(day.day)}</text>
                )}
              </g>
            )
          })}
        </svg>
        {shown !== undefined && hover !== undefined && (
          <div className={css.tip} role="status"
            style={{ left: `${((x(hover) + bar / 2) / CHART.width) * 100}%`, transform: hover > days.length / 2 ? 'translateX(-100%)' : undefined }}>
            <p className={css.tipTitle}>{longDay(shown.day, t)}</p>
            <p>{t('usage.dayTokens', { input: tokens(shown.input_tokens, t), output: tokens(shown.output_tokens, t) })}</p>
            <p>{t('usage.dayCache', { cached: tokens(shown.cached_tokens, t) })}</p>
            <p>{t(shown.calls === 1 ? 'usage.daySingleCall' : 'usage.dayCalls', { count: shown.calls })}</p>
          </div>
        )}
      </div>
      <p className={css.legend}>{t('usage.legend')}</p>
    </section>
  )
}

/** 按模型: most tokens first, a total row at the end. */
function ModelTable({ stats, t }: { readonly stats: UsageStats } & PropsLocale<'settings'>): ReactNode {
  return (
    <section className={css.card}>
      <h4 className={css.cardTitle}>{t('usage.byModel')}</h4>
      <table className={css.table}>
        <thead>
          <tr><th>{t('usage.model')}</th><th className={css.num}>{t('usage.calls')}</th>
            <th className={css.num}>{t('usage.input')}</th>
            <th className={css.num}>{t('usage.cached')}</th><th className={css.num}>{t('usage.output')}</th></tr>
        </thead>
        <tbody>
          {stats.models.map(model => (
            <tr key={model.model}>
              <td>
                {model.display_name}
                {model.subscription === true && <span className={css.subscription}>{t('usage.subscription')}</span>}
              </td>
              <td className={clsx(css.num, model.calls_unreported === true && css.unreported)}>
                {model.calls_unreported === true ? t('usage.notReported') : model.calls}
              </td>
              <td className={css.num}>{tokens(model.input_tokens, t)}</td><td className={css.num}>{tokens(model.cached_tokens, t)}</td>
              <td className={css.num}>{tokens(model.output_tokens, t)}</td>
            </tr>
          ))}
          <tr className={css.totalRow}>
            <td>{t('usage.total')}</td><td className={css.num}>{stats.totals.calls}</td>
            <td className={css.num}>{tokens(stats.totals.input_tokens, t)}</td>
            <td className={css.num}>{tokens(stats.totals.cached_tokens, t)}</td>
            <td className={css.num}>{tokens(stats.totals.output_tokens, t)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  )
}

const timeText = (iso: string, chinese: boolean): string => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(chinese ? 'zh-CN' : 'en-US', { hour12: false })
}

/** 最近调用: 20 at a time, newest first. */
function RecentCalls({ calls, t }: { readonly calls: readonly UsageCall[] } & PropsLocale<'settings'>): ReactNode {
  const [shown, setShown] = useState(PAGE)
  const chinese = isChinese()
  return (
    <section className={css.card}>
      <h4 className={css.cardTitle}>{t('usage.recent')}</h4>
      <table className={css.table}>
        <thead>
          <tr><th>{t('usage.time')}</th><th>{t('usage.model')}</th><th className={css.num}>{t('usage.input')}</th>
            <th className={css.num}>{t('usage.cached')}</th><th className={css.num}>{t('usage.output')}</th></tr>
        </thead>
        <tbody>
          {calls.slice(0, shown).map((row, index) => (
            <tr key={`${row.t}-${index}`}>
              <td>{timeText(row.t, chinese)}</td>
              <td>{modelName(row.model ?? '')}</td>
              <td className={css.num}>{(row.input ?? 0).toLocaleString('en-US')}</td>
              <td className={css.num}>{(row.cached ?? 0).toLocaleString('en-US')}</td>
              <td className={css.num}>{(row.output ?? 0).toLocaleString('en-US')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {calls.length > shown && (
        <button type="button" className={css.more} onClick={() => { setShown(count => count + PAGE) }}>{t('usage.more')}</button>
      )}
    </section>
  )
}
