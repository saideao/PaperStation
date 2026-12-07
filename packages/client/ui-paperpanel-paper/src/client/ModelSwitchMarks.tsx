/**
 * 本机 Agent in a conversation (#UI-design:#22, Max a7a90357 1, 3): switching between a local agent and any other model
 * (either way, or between two agents) draws a centred grey divider where the switch happened — 「已换成 Claude Code（你的
 * 订阅）· 它看不到上面的内容，从下一条开始」 — because the new model starts its own context from the next message (Otto 9).
 * Switching between API-key models draws nothing, as before. A switch made right after another, before any new message,
 * replaces it. Saved restart marks from older conversations still render.
 *
 * The marks are the renderer's (kept per conversation in localStorage), not the session's history. Until the next
 * message they sit above the input box (under the last message); then above that message, found by its anchor seq.
 */
import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { isLocal, useLocalAgents } from './local-agents.ts'
import { modelName } from './reviewers.tsx'
import css from './ModelSwitchMarks.module.css'

type T = PropsLocale<'paperpanelPaper'>['t']

/** A divider: after which user row (anchor seq) it was made, and what it says. */
interface Mark {
  readonly afterSeq: number
  readonly kind: 'switch' | 'restart'
  /** The new model's name (a switch). */
  readonly name?: string
}

interface Marks {
  /** The model the conversation was on when last seen. */
  readonly last?: { readonly provider: string; readonly model: string }
  readonly marks: readonly Mark[]
}

const key = (sessionId: string): string => `pp-model-marks:${sessionId}`
const cache = new Map<string, Marks>()
/** The highest user-row anchor seq rendered per conversation (this launch). */
const seenSeq = new Map<string, number>()
/** Every user row's anchor seq rendered per conversation (to find the first row after a mark). */
const seenRows = new Map<string, Set<number>>()
const listeners = new Set<() => void>()
let version = 0

function read(sessionId: string): Marks {
  const kept = cache.get(sessionId)
  if (kept !== undefined) return kept
  let value: Marks = { marks: [] }
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key(sessionId)) ?? 'null')
    if (typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as Marks).marks)) value = parsed as Marks
  } catch { /* a new conversation */ }
  cache.set(sessionId, value)
  return value
}

function write(sessionId: string, value: Marks): void {
  cache.set(sessionId, value)
  try { localStorage.setItem(key(sessionId), JSON.stringify(value)) } catch { /* private mode: this launch only */ }
  version += 1
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const useVersion = (): number => useSyncExternalStore(subscribe, () => version)

/** Add a mark after the latest user row; a mark no message has followed yet is replaced. */
function addMark(sessionId: string, mark: Omit<Mark, 'afterSeq'>, last?: Marks['last']): void {
  const after = seenSeq.get(sessionId)
  const current = read(sessionId)
  // A brand-new conversation has nothing above to forget.
  if (after === undefined) { write(sessionId, { ...current, ...(last === undefined ? {} : { last }) }); return }
  const kept = current.marks.filter(item => item.afterSeq < after)
  const keptLast = last ?? current.last
  write(sessionId, { ...(keptLast === undefined ? {} : { last: keptLast }), marks: [...kept, { afterSeq: after, ...mark }] })
}

/** Note a user row as rendered (its anchor seq), so a later switch knows where it happened. */
function noteSeq(sessionId: string, seq: number): void {
  const rows = seenRows.get(sessionId) ?? new Set<number>()
  rows.add(seq)
  seenRows.set(sessionId, rows)
  const before = seenSeq.get(sessionId)
  if (before !== undefined && before >= seq) return
  seenSeq.set(sessionId, seq)
  version += 1
  queueMicrotask(() => { for (const listener of listeners) listener() })
}

function Divider({ mark, t }: { readonly mark: Mark; readonly t: T }): ReactNode {
  return (
    <div className={css.divider} role="separator" data-pp-model-switch={mark.kind}>
      <span className={css.line} aria-hidden="true" />
      <span className={css.text}>
        {mark.kind === 'restart' ? t('local.restartMark') : t('local.switchMark', { name: mark.name ?? '' })}
      </span>
      <span className={css.line} aria-hidden="true" />
    </div>
  )
}

/** Session props a dock or row decoration gets. */
interface SessionView {
  readonly sessionId: string
  readonly useProjection: (name: 'modelSelection') => {
    readonly next?: { readonly provider: string; readonly model: string } | null
    readonly lastUsed?: { readonly provider: string; readonly model: string } | null
  } | null | undefined
}

/**
 * Above the input box: watches the conversation's model and keeps the marks; shows the mark no message has followed yet.
 * @returns the pending divider, or nothing.
 */
export function ModelSwitchDock({ sessionId, useProjection, t }: SessionView & PropsLocale<'paperpanelPaper'>): ReactNode {
  useVersion()
  const { options } = useLocalAgents()
  const projection = useProjection('modelSelection')
  const selection = projection?.next ?? projection?.lastUsed ?? undefined
  useEffect(() => {
    if (selection == null) return
    const { last } = read(sessionId)
    const now = { provider: selection.provider, model: selection.model }
    if (last === undefined) { write(sessionId, { ...read(sessionId), last: now }); return }
    if (last.provider === now.provider && last.model === now.model) return
    // A divider only where a local agent is on either side and the agent changes (API-key ↔ API-key: as before).
    const crosses = (isLocal(last.provider) || isLocal(now.provider)) && last.provider !== now.provider
    if (!crosses) { write(sessionId, { ...read(sessionId), last: now }); return }
    const name = modelName(options, now.provider, now.model, t)
    addMark(sessionId, { kind: 'switch', name }, now)
  }, [sessionId, selection?.provider, selection?.model, options, t])
  const after = seenSeq.get(sessionId)
  const pending = read(sessionId).marks.at(-1)
  if (pending === undefined || after === undefined || after > pending.afterSeq) return null
  return <Divider mark={pending} t={t} />
}

/**
 * Above a user row: notes the row, and shows the mark made before it when this is the first row after that mark.
 * @returns the divider, or nothing.
 */
export function ModelSwitchBefore({ sessionId, anchorSeq, kind, t }: {
  readonly sessionId: string
  readonly anchorSeq?: number | undefined
  readonly kind: 'user' | 'steering'
} & PropsLocale<'paperpanelPaper'>): ReactNode {
  useVersion()
  useEffect(() => { if (anchorSeq !== undefined && kind === 'user') noteSeq(sessionId, anchorSeq) }, [sessionId, anchorSeq, kind])
  if (anchorSeq === undefined || kind !== 'user') return null
  const { marks } = read(sessionId)
  // This row is the first after a mark: the mark came before it, and no row seen sits between the two.
  const mark = marks.findLast(item => item.afterSeq < anchorSeq)
  if (mark === undefined) return null
  const rowsBetween = [...(seenRows.get(sessionId) ?? [])].some(seq => seq > mark.afterSeq && seq < anchorSeq)
  return rowsBetween ? null : <Divider mark={mark} t={t} />
}
