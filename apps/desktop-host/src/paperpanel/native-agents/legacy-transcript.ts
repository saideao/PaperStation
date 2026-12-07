import { isAppendSurfaceEvent, type SessionEvent } from '@deepseek-ai/dsh-session'
import type { SessionHandle } from '@deepseek-ai/dsh-session-persistence'
import type { NativeAgentLegacyHistory, NativeAgentLegacyMessage } from '@paperpanel/schemas/native-agents'
import type { storedLegacySelection } from '../runtime/cli-conversation.ts'

const PAGE_SIZE = 40
const READ_EVENTS = 256

export interface LegacyTranscriptPreview {
  readonly selection: NonNullable<ReturnType<typeof storedLegacySelection>>
  readonly eventCount: number
  readonly latest?: NativeAgentLegacyHistory
}

function appendNewest(events: readonly SessionEvent[], newest: NativeAgentLegacyMessage[]): void {
  for (let index = events.length - 1; index >= 0 && newest.length <= PAGE_SIZE; index--) {
    const event = events[index]
    if (event === undefined || !isAppendSurfaceEvent(event)) continue
    const message = event.type === 'user/message' && event.data.source.kind === 'user' ? event.data
      : event.type === 'assistant/message' ? event.data.message : undefined
    if (message === undefined) continue
    const text = message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('')
    const attachments = message.content.flatMap(block =>
      (block.type === 'file' || block.type === 'image') && block.attachment.name !== undefined ? [block.attachment.name] : [])
    if (text.trim() !== '' || attachments.length !== 0) newest.push({ seq: event.seq, role: message.role, text, attachments })
  }
}

function page(newest: readonly NativeAgentLegacyMessage[], model: string, revision: string): NativeAgentLegacyHistory {
  const messages = newest.slice(0, PAGE_SIZE).reverse()
  const first = messages[0]
  return { model, messages, ...(newest.length <= PAGE_SIZE || first === undefined ? {} : { older: { before: first.seq, revision } }) }
}

/** Derive a bounded preview during the existing background catalog scan. */
export function latestLegacyPage(events: readonly SessionEvent[], model: string, revision: string): NativeAgentLegacyHistory {
  const newest: NativeAgentLegacyMessage[] = []
  appendNewest(events, newest)
  return page(newest, model, revision)
}

/** Walk only the requested part of the validated log, newest events first. */
export async function olderLegacyPage(
  handle: SessionHandle, before: number, model: string, revision: string, signal: AbortSignal,
): Promise<NativeAgentLegacyHistory> {
  const newest: NativeAgentLegacyMessage[] = []
  while (before > 0 && newest.length <= PAGE_SIZE) {
    const offset = Math.max(0, before - READ_EVENTS)
    const { events } = await handle.read(offset, before - offset, { signal })
    appendNewest(events, newest)
    before = offset
  }
  return page(newest, model, revision)
}
