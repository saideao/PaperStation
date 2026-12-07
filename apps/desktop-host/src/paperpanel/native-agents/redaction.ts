/** Keep submitted secrets out of native Agent display events, including split streaming chunks. */
import type { DriverEvent } from './service.ts'

const MASK = '[redacted]'

export class NativeAgentRedaction {
  private readonly values = new Set<string>()
  private readonly tails = new Map<string, string>()
  private readonly offsets = new Map<string, number>()

  /**
   * Protect an exact value for the rest of this turn.
   * @param value A credential or a masked form answer.
   */
  add(value: string): void {
    if (value !== '') this.values.add(value)
  }

  /**
   * Redact exact submitted secrets in a complete display field.
   * @param value The provider's display text.
   * @returns Text with known secrets masked.
   */
  text(value: string): string {
    for (const secret of this.values) value = value.replaceAll(secret, MASK)
    return value
  }

  /**
   * Project a live provider event, holding only possible secret prefixes across distinct streams.
   * @param event The current turn's provider event.
   * @returns A safe display event, when usable text is available.
   */
  event(event: DriverEvent): DriverEvent | undefined {
    if (this.values.size === 0) return event
    switch (event.type) {
      case 'message.delta': {
        const text = this.chunk('message:' + event.messageId + ':' + event.blockId, event.text)
        return text === '' ? undefined : { ...event, text }
      }
      case 'message.final':
        this.tails.delete('message:' + event.messageId + ':' + event.blockId)
        return { ...event, text: this.text(event.text) }
      case 'tool.outputDelta': {
        const key = 'tool:' + event.toolId + ':' + (event.stream ?? '')
        const text = this.chunk(key, event.text)
        const offset = this.offsets.get(key) ?? event.offset
        this.offsets.set(key, offset + text.length)
        return text === '' && event.truncated !== true ? undefined : { ...event, offset, text }
      }
      case 'tool.upsert':
        return {
          ...event,
          ...(event.title === undefined ? {} : { title: this.text(event.title) }),
          ...(event.command === undefined ? {} : { command: this.text(event.command) }),
          ...(event.locations === undefined ? {} : { locations: event.locations.map(item => ({ ...item, path: this.text(item.path) })) }),
          ...(event.content === undefined ? {} : { content: event.content.map((item) => {
            if (item.type === 'text' || item.type === 'terminalExcerpt') return { ...item, text: this.text(item.text) }
            if (item.type === 'diff') return {
              ...item, path: this.text(item.path),
              ...(item.oldText === undefined ? {} : { oldText: this.text(item.oldText) }),
              ...(item.newText === undefined ? {} : { newText: this.text(item.newText) }),
              ...(item.patch === undefined ? {} : { patch: this.text(item.patch) }),
            }
            if (item.type === 'link') return { type: 'unavailable' as const }
            return item
          }) }),
        }
      case 'plan.changed':
        return {
          ...event, entries: event.entries.map(item => ({ ...item, text: this.text(item.text) })),
          ...(event.explanation === undefined ? {} : { explanation: this.text(event.explanation) }),
        }
      case 'session.changed':
        return event.title === undefined ? event : { ...event, title: this.text(event.title) }
      case 'usage.updated':
        return event.actualModel === undefined ? event : { ...event, actualModel: this.text(event.actualModel) }
      default: return event
    }
  }

  private chunk(key: string, input: string): string {
    const combined = this.text((this.tails.get(key) ?? '') + input)
    let tail = ''
    for (const secret of this.values) {
      for (let count = Math.min(secret.length - 1, combined.length); count > tail.length; count -= 1) {
        const prefix = secret.slice(0, count)
        if (combined.endsWith(prefix)) { tail = prefix; break }
      }
    }
    if (tail === '') { this.tails.delete(key); return combined }
    this.tails.set(key, tail)
    return combined.slice(0, -tail.length)
  }
}
