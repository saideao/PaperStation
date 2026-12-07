/**
 * PaperStation: a reply whose tool-call arguments are not valid JSON (an unescaped quote, markup mixed into the
 * arguments) is retried instead of ending the run. The relay route counts MALFORMED_RESPONSE as retryable
 * (packages/bundle/base/cordis.patch.yml, retryPolicy); this module tells the model, in the retried request only, which
 * call was broken and how, so it writes the call again rather than repeating the mistake. When the retries run out the
 * turn fails as before and the run ends as 「中途停了」 with what it has. Every agent on the relay route gets this: the
 * reviews, cross review, magic revise, 导入意见, the paper assistant and new chat.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-llm-pi-ai'
import { COMMON_PROMPTS, fill } from '@paperpanel/core'

/** The code a reply with broken tool-call arguments fails with. */
export const MALFORMED_CODE = 'MALFORMED_RESPONSE'

/**
 * What to tell the model about a broken tool call: common.message.tool_args_invalid (a program message, sent in the
 * retried request only), with the parse error's line when the failure names one.
 * @param message - the failure message (`Tool call "<name>": <what is wrong>\n\nReceived arguments:\n…`).
 * @returns the note.
 */
export function malformedNote(message: string): string {
  // A failure on the user's own provider carries byok.ts's mark first.
  const [, name, problem] = /^(?:\[byok\] )?Tool call "([^"]+)": ([^\n]*)/u.exec(message) ?? []
  const text = (id: string, values: Record<string, string>): string => fill(COMMON_PROMPTS.texts[id] ?? '', values, COMMON_PROMPTS.constants)
  return text('common.message.tool_args_invalid', {
    tool_name: name ?? '某个工具',
    parse_error_line: problem === undefined ? '' : text('common.message.tool_args_invalid.error', { parse_error: problem }),
  })
}

/**
 * A request body with the note as its last user message.
 * @param body - the request body.
 * @param note - the note.
 * @returns a copy with the note, or the body itself when it has no message list.
 */
export function withMalformedNote(body: unknown, note: string): unknown {
  if (body === null || typeof body !== 'object') return body
  const record = body as { messages?: unknown }
  if (!Array.isArray(record.messages)) return body
  return { ...record, messages: [...record.messages as unknown[], { role: 'user', content: note }] }
}

/**
 * Note a session's broken tool call when its request is retried, and put the note in the retried request.
 * @param ctx - Host root context.
 */
export function installMalformedRetryNotes(ctx: Context): void {
  const notes = new Map<string, string>()
  ctx.on('session/event', (session: { id?: string } | undefined, event) => {
    const id = session?.id
    if (id === undefined) return
    const { type, data } = event as unknown as { type: string; data?: { failure?: { code?: string; message?: string } } }
    if (type === 'llm/retry') {
      if (data?.failure?.code === MALFORMED_CODE) notes.set(id, malformedNote(data.failure.message ?? ''))
      else notes.delete(id)
    } else if (type === 'assistant/message' || type === 'turn/end') {
      notes.delete(id)
    }
  })
  ctx.on('llm-pi-ai/request-payload', (request, _payload, next) => {
    const body = next()
    const note = request.sessionId === undefined ? undefined : notes.get(String(request.sessionId))
    return note === undefined ? body : withMalformedNote(body, note)
  })
}
