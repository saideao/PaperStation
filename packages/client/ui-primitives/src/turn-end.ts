/**
 * The line that ends a turn, the same in Chat, on the Code Agent page and in the paper sidebar (Max #底座:#60
 * 387e10cc, f84e4161): 「已完成 · N 步 · 用时 X」 / "Done · N steps · X", the step count only when the turn used tools,
 * "1 step" in the singular, then the usage when the source reports it (「输入 1.2k · 输出 340 token」). The status word
 * comes from here too, so a stopped or failed turn is worded in the same place.
 *
 * Words come from each surface's own dictionary as unfilled templates (`{n}`, `{duration}`); the order, the separator,
 * when a part is left out and how a duration is written live only here.
 */

/** How a turn ended. */
export type TurnEndStatus = 'done' | 'stopped' | 'failed' | 'refused' | 'limitReached' | 'unknown'

/** The words a surface supplies, as its dictionary's templates. */
export interface TurnEndLabels {
  /** The status word for each ending the surface shows: 已完成 / Done, 已停止 / Stopped, … */
  readonly status: Readonly<Partial<Record<TurnEndStatus, string>>>
  /** Tool steps: `{n} 步` / `{n} step` (one) and `{n} steps` (other). */
  readonly steps: { readonly one: string; readonly other: string }
  /** The elapsed time around a duration: `用时 {duration}` / `{duration}`. */
  readonly elapsed: string
  /** Duration units with their spacing: ` 小时 `, ` 分 `, ` 秒` / `h `, `m `, `s`. */
  readonly units: { readonly hour: string; readonly minute: string; readonly second: string }
  /** Usage: `输入 {n}` / `输出 {n} token`; leave out what the surface never shows. */
  readonly input?: string | undefined
  readonly output?: string | undefined
}

/** What a turn's ending reports. */
export interface TurnEnd {
  readonly status: TurnEndStatus
  /** Tool calls in the turn; none or 0 leaves the step count out. */
  readonly steps?: number | undefined
  readonly durationMs?: number | undefined
  /** Token counts, only when the source reports them. */
  readonly usage?: { readonly input?: number | undefined; readonly output?: number | undefined } | undefined
  /** Further notes after the usage, already in the surface's words (「强制停止」). */
  readonly notes?: readonly string[] | undefined
}

/** One run of the line: a number (for tabular figures) or the words around it. */
export interface TurnEndPart {
  readonly text: string
  readonly numeric: boolean
}

const SEPARATOR = ' · '

/**
 * A token count as the line writes it: 340, 1.2k, 12k.
 * @param count - tokens.
 * @returns the count.
 */
export function compactCount(count: number): string {
  if (count < 1000) return String(count)
  const thousands = count / 1000
  return `${thousands >= 10 ? Math.round(thousands) : Math.round(thousands * 10) / 10}k`
}

/** Split a template at `{name}`, putting the given parts in its place. */
function fill(template: string, name: string, value: readonly TurnEndPart[]): TurnEndPart[] {
  const token = `{${name}}`
  const at = template.indexOf(token)
  if (at < 0) return [{ text: template, numeric: false }]
  return [
    { text: template.slice(0, at), numeric: false },
    ...value,
    { text: template.slice(at + token.length), numeric: false },
  ].filter(part => part.text !== '')
}

/**
 * A duration in whole seconds, counted down as a clock counts and at least one: 「6 秒」「1 分 5 秒」「1 小时 0 分 5 秒」 /
 * 6s, 1m 5s, 1h 0m 5s. The live clock while a turn runs and the line that ends it both write time this way (Cindy
 * #底座:#60 878a1f5c), so a turn never shows 5 秒 running and then 6 秒 at its end.
 * @param ms - elapsed milliseconds.
 * @param units - the surface's units with their spacing.
 * @returns numbers and units in order.
 */
export function durationParts(ms: number, units: TurnEndLabels['units']): TurnEndPart[] {
  const total = Math.max(1, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const seconds = total % 60
  const parts: TurnEndPart[] = []
  const add = (value: number, unit: string) => { parts.push({ text: String(value), numeric: true }, { text: unit, numeric: false }) }
  if (hours > 0) add(hours, units.hour)
  if (total >= 60) add(minutes, units.minute)
  add(seconds, units.second)
  return parts
}

/**
 * The end-of-turn line, as parts.
 * @param end - how the turn ended, its steps, duration and usage.
 * @param labels - the surface's words.
 * @returns the line's runs in order, numbers marked.
 */
export function turnEndParts(end: TurnEnd, labels: TurnEndLabels): TurnEndPart[] {
  const segments: TurnEndPart[][] = [[{ text: labels.status[end.status] ?? '', numeric: false }]]
  const steps = end.steps ?? 0
  if (steps > 0) {
    segments.push(fill(steps === 1 ? labels.steps.one : labels.steps.other, 'n', [{ text: String(steps), numeric: true }]))
  }
  if (end.durationMs !== undefined) segments.push(fill(labels.elapsed, 'duration', durationParts(end.durationMs, labels.units)))
  for (const [count, template] of [[end.usage?.input, labels.input], [end.usage?.output, labels.output]] as const) {
    if (count !== undefined && template !== undefined) segments.push(fill(template, 'n', [{ text: compactCount(count), numeric: true }]))
  }
  for (const note of end.notes ?? []) segments.push([{ text: note, numeric: false }])
  return segments.filter(segment => segment.length > 0 && segment.some(part => part.text !== ''))
    .flatMap((segment, index) => index === 0 ? segment : [{ text: SEPARATOR, numeric: false }, ...segment])
}

/**
 * The end-of-turn line as text.
 * @param end - how the turn ended, its steps, duration and usage.
 * @param labels - the surface's words.
 * @returns the line.
 */
export function turnEndText(end: TurnEnd, labels: TurnEndLabels): string {
  return turnEndParts(end, labels).map(part => part.text).join('')
}
