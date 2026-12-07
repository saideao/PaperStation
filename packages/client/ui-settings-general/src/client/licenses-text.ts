/**
 * PaperStation (Max brand/licenses-page): the open-source licence text, read from the plain-text file the package
 * build writes, and the pieces the page draws from it: each entry's first line (「名字 版本 — 许可名」) in bold, search
 * hits marked.
 */

/** One run of the text as the page draws it. */
export interface LicenseSegment {
  readonly text: string
  /** The first line of an entry. */
  readonly head: boolean
  /** Index of the search hit this run belongs to; undefined outside hits. */
  readonly hit?: number | undefined
}

const HEAD = /^\S.* — \S.*$/u
const RULE = /^={4,}$/u

/**
 * What the page draws in bold: each entry's first line (「名字 版本 — 许可」, Kai 6c30882e; the base itself has no
 * version) and each section title between two rules of 「=」.
 * @param text - the whole file.
 * @returns [start, end) offsets.
 */
export function headRanges(text: string): Array<readonly [number, number]> {
  const lines: Array<readonly [number, number]> = []
  let start = 0
  for (;;) {
    const newline = text.indexOf('\n', start)
    const end = newline === -1 ? text.length : newline
    lines.push([start, end])
    if (newline === -1) break
    start = newline + 1
  }
  const line = (index: number): string => {
    const range = lines[index]
    return range === undefined ? '' : text.slice(range[0], range[1])
  }
  const ranges: Array<readonly [number, number]> = []
  for (const [index, range] of lines.entries()) {
    const value = line(index)
    const entry = (index === 0 || line(index - 1).trim() === '') && value.length <= 160 && HEAD.test(value)
    const section = index > 0 && RULE.test(line(index - 1)) && RULE.test(line(index + 1)) && value.trim() !== ''
    if (entry || section) ranges.push(range)
  }
  return ranges
}

/** At most this many hits are marked; the counter says so when there are more. */
export const MAX_HITS = 5000

/**
 * Where the query occurs, ignoring case.
 * @param text - the whole file.
 * @param query - what the user typed (trimmed by the caller).
 * @returns [start, end) offsets, in order, at most MAX_HITS.
 */
export function findHits(text: string, query: string): Array<readonly [number, number]> {
  if (query === '') return []
  const haystack = text.toLowerCase()
  const needle = query.toLowerCase()
  const hits: Array<readonly [number, number]> = []
  for (let at = haystack.indexOf(needle); at !== -1 && hits.length < MAX_HITS; at = haystack.indexOf(needle, at + needle.length)) {
    hits.push([at, at + needle.length])
  }
  return hits
}

/**
 * The text cut wherever bold or a hit starts or ends.
 * @param text - the whole file.
 * @param heads - headRanges(text).
 * @param hits - findHits(text, query).
 * @returns the runs, covering the text exactly once.
 */
export function segments(text: string, heads: ReadonlyArray<readonly [number, number]>, hits: ReadonlyArray<readonly [number, number]>):
LicenseSegment[] {
  const cuts = new Set<number>([0, text.length])
  for (const [a, b] of heads) { cuts.add(a); cuts.add(b) }
  for (const [a, b] of hits) { cuts.add(a); cuts.add(b) }
  const points = [...cuts].sort((a, b) => a - b)
  const out: LicenseSegment[] = []
  let headAt = 0
  let hitAt = 0
  for (let index = 0; index + 1 < points.length; index += 1) {
    const from = points[index] ?? 0
    const to = points[index + 1] ?? 0
    if (to <= from) continue
    while (headAt < heads.length && (heads[headAt]?.[1] ?? 0) <= from) headAt += 1
    while (hitAt < hits.length && (hits[hitAt]?.[1] ?? 0) <= from) hitAt += 1
    const head = heads[headAt] !== undefined && (heads[headAt]?.[0] ?? 0) <= from
    const hit = hits[hitAt] !== undefined && (hits[hitAt]?.[0] ?? 0) <= from ? hitAt : undefined
    const last = out.at(-1)
    // Plain neighbours merge, so a long file stays a few hundred nodes.
    if (last !== undefined && last.head === head && last.hit === undefined && hit === undefined) {
      out[out.length - 1] = { text: last.text + text.slice(from, to), head }
    } else {
      out.push({ text: text.slice(from, to), head, hit })
    }
  }
  return out
}

/**
 * Where Chromium's own section goes: after the Electron entry (Max 9bd96829), i.e. at the start of the entry that
 * follows it; the end of the text when there is no Electron entry.
 * @param text - the whole file.
 * @param heads - headRanges(text).
 * @returns the offset.
 */
export function chromiumAt(text: string, heads: ReadonlyArray<readonly [number, number]>): number {
  const electron = heads.findIndex(([a, b]) => /^electron \d/iu.test(text.slice(a, b)))
  if (electron === -1) return text.length
  // The whole Electron entry, licence text included, ends where the next entry or section starts (Max eaebf76f).
  const next = heads[electron + 1]?.[0]
  if (next === undefined) return text.length
  // A section title sits between two rules: go back to the start of the rule above it.
  const lineStart = (at: number): number => text.lastIndexOf('\n', at - 2) + 1
  const above = lineStart(next)
  return RULE.test(text.slice(above, next - 1)) ? above : next
}

/**
 * The runs split at an offset, for a block drawn between them.
 * @param runs - segments(...) of the whole text.
 * @param at - the offset.
 * @returns the runs before and after it.
 */
export function splitRuns(runs: readonly LicenseSegment[], at: number): [LicenseSegment[], LicenseSegment[]] {
  const before: LicenseSegment[] = []
  const after: LicenseSegment[] = []
  let offset = 0
  for (const run of runs) {
    const end = offset + run.text.length
    if (end <= at) before.push(run)
    else if (offset >= at) after.push(run)
    else {
      before.push({ ...run, text: run.text.slice(0, at - offset) })
      after.push({ ...run, text: run.text.slice(at - offset) })
    }
    offset = end
  }
  return [before, after]
}

/** The desktop bridge Kai's main process exposes (88486a184d); absent outside the packaged app. */
interface LicensesBridge {
  text(): Promise<{ readonly ok: boolean; readonly text?: string; readonly chromium?: boolean }>
  openChromium?: () => Promise<unknown> | undefined
}

const bridge = (): LicensesBridge | undefined => (globalThis as { paperpanelLicenses?: LicensesBridge }).paperpanelLicenses

/** The licence file as the page shows it; `chromium` says whether Chromium's own notices can be opened. */
export interface LicenseFile { readonly text: string; readonly chromium: boolean }

/**
 * The file the package build writes into the app's Resources, or undefined when this run has none (not packaged).
 * @returns the text.
 */
export async function loadLicenseText(): Promise<LicenseFile | undefined> {
  const source = bridge()
  if (source === undefined) return undefined
  try {
    const reply = await source.text()
    if (!reply.ok || reply.text === undefined || reply.text.trim() === '') return undefined
    return { text: reply.text, chromium: reply.chromium === true && typeof source.openChromium === 'function' }
  } catch {
    return undefined
  }
}

/** Opens Electron's own Chromium notices (a local HTML file, about 20 MB) in a separate read-only window. */
export function openChromiumNotices(): void {
  void Promise.resolve(bridge()?.openChromium?.()).catch((error: unknown) => { console.warn('[settings] chromium notices', error) })
}
