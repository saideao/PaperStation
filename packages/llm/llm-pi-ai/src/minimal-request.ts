/**
 * PaperStation: requests to a user's own OpenAI-compatible endpoint carry as little as they can. The output cap pi-ai
 * adds on its own is left out (only a cap the caller asked for goes); a parameter the endpoint rejects by name is
 * changed the way the rejection says, or removed, and the request sent again. No table of which provider spells which
 * parameter how: the endpoint's own answer decides.
 */

/** The output-cap spellings. One family: an endpoint that names any of them is talking about the cap. */
const OUTPUT_CAPS = ['max_tokens', 'max_completion_tokens', 'max_output_tokens'] as const

/** What a request cannot go without; never removed, whatever the error says. */
const ESSENTIAL = new Set(['model', 'messages', 'stream', 'tools'])

/** Statuses an endpoint answers a request it does not accept with. */
const REJECTED = new Set([400, 422])

/** Most times one request is sent again; each time changed. */
const MAX_RESENDS = 3

/** Numbers below this in a rejection are not an allowed maximum (`[1, 8192]`: the 1). */
const MIN_ALLOWED_CAP = 1024

/**
 * The cap sent after a reply came back cut short with none: the endpoint's own default was too small. Enough for a
 * review step's several findings; an endpoint that allows less says so and the cap follows what it says.
 */
export const FALLBACK_OUTPUT_CAP = 32_768

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCap(name: string): boolean {
  return (OUTPUT_CAPS as readonly string[]).includes(name)
}

/**
 * Remove the output cap from a chat-completions body, in place (pi-ai keeps the object it built unless a hook returns
 * a new one).
 * @param payload - the request body pi-ai built.
 */
export function stripOutputCap(payload: unknown): void {
  if (!isRecord(payload)) return
  for (const name of OUTPUT_CAPS) Reflect.deleteProperty(payload, name)
}

/**
 * Put the fallback cap on a chat-completions body, in place, under the most widely read name (`max_tokens`); an
 * endpoint that wants another name says so and {@link reviseRejected} renames it.
 * @param payload - the request body pi-ai built (its own cap, sized to the context left, bounds the fallback).
 */
export function setFallbackCap(payload: unknown): void {
  if (!isRecord(payload)) return
  const own = OUTPUT_CAPS.map(name => payload[name]).find((value): value is number => typeof value === 'number' && value > 0)
  stripOutputCap(payload)
  payload.max_tokens = Math.min(own ?? FALLBACK_OUTPUT_CAP, FALLBACK_OUTPUT_CAP)
}

/** Whether `text` names `name` as a whole word (`max_tokens` is not found inside `max_tokens_x`). */
function names(text: string, name: string): boolean {
  return new RegExp(`(?:^|[^A-Za-z0-9_])${name}(?:$|[^A-Za-z0-9_])`, 'u').test(text)
}

/**
 * Change `sent` the way an endpoint's rejection asks, in place. Every optional top-level parameter the rejection names
 * is removed, except the output cap, which is first lowered to the largest smaller number (1024 or more) the rejection
 * gives (its allowed maximum), else renamed to the other spelling the rejection names, else removed.
 * @param body - the endpoint's answer to the rejected request (JSON `{ error: { message, param, code } }` or text).
 * @param sent - the request body that was sent; changed in place.
 * @returns what was changed, for the log; empty when the rejection names nothing the request carries.
 */
export function reviseRejected(body: string, sent: Record<string, unknown>): string[] {
  let error: unknown
  try { error = JSON.parse(body) as unknown } catch { error = undefined }
  const detail = isRecord(error) && isRecord(error.error) ? error.error : isRecord(error) ? error : {}
  const param = typeof detail.param === 'string' ? detail.param : undefined
  const message = typeof detail.message === 'string' ? detail.message : body
  const mentioned = (name: string): boolean => param === name || names(message, name)
  const changes: string[] = []
  const caps = Object.keys(sent).filter(isCap)
  const cap = caps[0]
  if (cap !== undefined && OUTPUT_CAPS.some(mentioned)) {
    const value = sent[cap]
    const allowed = typeof value === 'number'
      ? Math.max(0, ...(message.match(/\d+/gu) ?? []).map(Number).filter(n => n >= MIN_ALLOWED_CAP && n < value))
      : 0
    const other = OUTPUT_CAPS.find(name => !caps.includes(name) && names(message, name) && param !== name)
    for (const name of caps) Reflect.deleteProperty(sent, name)
    if (allowed > 0) {
      sent[cap] = allowed
      changes.push(`${cap}=${String(allowed)}`)
    } else if (other !== undefined && mentioned(cap)) {
      sent[other] = value
      changes.push(`${cap}->${other}`)
    } else {
      changes.push(`-${caps.join(',')}`)
    }
  }
  for (const name of Object.keys(sent)) {
    if (ESSENTIAL.has(name) || isCap(name) || !mentioned(name)) continue
    Reflect.deleteProperty(sent, name)
    changes.push(`-${name}`)
  }
  return changes
}

/**
 * Apply changes {@link reviseRejected} made to an earlier request to this one, in place, so an endpoint is not asked
 * the same rejected thing on every request.
 * @param sent - the request body about to be sent.
 * @param changes - what was changed before, in order (`-a,b` removed, `a->b` renamed, `a=N` lowered to N).
 * @returns whether anything changed.
 */
export function applyRevisions(sent: Record<string, unknown>, changes: readonly string[]): boolean {
  let changed = false
  for (const change of changes) {
    const [, from, to] = /^(\w+)->(\w+)$/u.exec(change) ?? []
    const [, capped, limit] = /^(\w+)=(\d+)$/u.exec(change) ?? []
    if (change.startsWith('-')) {
      for (const name of change.slice(1).split(',')) {
        if (name in sent) { Reflect.deleteProperty(sent, name); changed = true }
      }
    } else if (from !== undefined && to !== undefined && from in sent) {
      sent[to] = sent[from]
      Reflect.deleteProperty(sent, from)
      changed = true
    } else if (capped !== undefined && limit !== undefined) {
      const value = sent[capped]
      if (typeof value === 'number' && value > Number(limit)) { sent[capped] = Number(limit); changed = true }
    }
  }
  return changed
}

function withoutContentLength(headers: HeadersInit | undefined): HeadersInit | undefined {
  if (headers === undefined) return undefined
  const copy = new Headers(headers)
  copy.delete('content-length')
  return copy
}

/**
 * A fetch that, when the endpoint rejects a JSON request (400/422) naming parameters the request carries, changes or
 * removes them as {@link reviseRejected} does and sends it again, a few times at most. What it changed is kept in
 * `learned` and applied to later requests before they go. Anything else passes through.
 * @param fetcher - the fetch underneath.
 * @param learned - changes made so far for this endpoint and model; appended to.
 * @returns the wrapped fetch.
 */
export function revisingRejectedRequests(fetcher: typeof fetch, learned: string[] = []): typeof fetch {
  return async (input, init) => {
    if (typeof init?.body !== 'string') return fetcher(input, init)
    let sent: unknown
    try { sent = JSON.parse(init.body) as unknown } catch { return fetcher(input, init) }
    if (!isRecord(sent)) return fetcher(input, init)
    const resent = (body: Record<string, unknown>): RequestInit => {
      const headers = withoutContentLength(init.headers)
      return { ...init, ...headers === undefined ? {} : { headers }, body: JSON.stringify(body) }
    }
    let request: RequestInit = applyRevisions(sent, learned) ? resent(sent) : init
    for (let resend = 0; ; resend++) {
      const response = await fetcher(input, request)
      if (!REJECTED.has(response.status) || resend >= MAX_RESENDS) return response
      const changes = reviseRejected(await response.clone().text().catch(() => ''), sent)
      if (changes.length === 0) return response
      learned.push(...changes)
      await response.body?.cancel().catch(() => undefined)
      request = resent(sent)
    }
  }
}
