/**
 * PaperStation 本机 Agent (#UI-design:#22, Kai via Cindy 6a1c0894, f76da061): which model provider a turn itself ran on.
 * A conversation can switch between an API-key model and a local agent, so a turn's error row and fork are judged by the
 * turn's own provider, never by the conversation's current model.
 *
 * A reply's own `providerMetadata` comes first: a local agent writes `cli:…` there but no request header, and the
 * rebuilt conversation (after a restart) lays the latest request config (`header.latest.prompt.config`) over every reply,
 * so a Codex reply would otherwise read as the API-key turn before it. The request config is the fallback.
 */
import type { ChatNode } from '../contract/chat-nodes.ts'
import type { ChatSnapshot } from '../contract/snapshot.ts'

type Named = { readonly provider?: string }
interface ReplyRecord { readonly providerMetadata?: Named; readonly requestConfig?: Named }

/** @returns the provider one reply recorded: its own identity first, then its request config. */
const replyProvider = (reply: ReplyRecord | undefined): string | undefined =>
  reply?.providerMetadata?.provider ?? reply?.requestConfig?.provider

/**
 * @param snapshot - the conversation's Chat snapshot.
 * @param turn - the turn.
 * @returns the provider the turn's replies recorded, or undefined when it has none (it failed before answering).
 */
export function turnProvider(snapshot: ChatSnapshot, turn: number): string | undefined {
  for (const key of snapshot.locations.getTurn(turn)) {
    const node = snapshot.nodes.get(key) as ChatNode | undefined
    if (node === undefined) continue
    type Replies = { readonly finalNode?: ReplyRecord; readonly closing?: { readonly finalNode?: ReplyRecord } | null }
    const data = node.data as Replies | undefined
    const provider = replyProvider(data?.finalNode) ?? replyProvider(data?.closing?.finalNode ?? undefined)
    if (provider !== undefined) return provider
  }
  return undefined
}

/** @returns whether a turn is the conversation's latest. */
export const isLatestTurn = (snapshot: ChatSnapshot, turn: number): boolean => snapshot.timeline.turnOrder.at(-1) === turn
