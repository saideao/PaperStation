/** Line-oriented app-server RPC over the current Codex process's owned pipes. */
import { StringDecoder } from 'node:string_decoder'
import { NativeAgentFailure } from './failure.ts'
import type { NativeAgentProcess } from './launch.ts'

type RpcId = string | number
type Fields = Record<string, unknown>
type Response = { resolve: (value: unknown) => void; reject: (error: Error) => void }

const MAX_FRAME_BYTES = 8 * 1024 * 1024

/**
 * Narrow a parsed JSON value to named fields.
 * @param value Any JSON value.
 * @returns Object fields, or an empty object when the value is not a record.
 */
export function fields(value: unknown): Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Fields : {}
}

/** One bidirectional request table per app-server connection. */
export class CodexWire {
  private readonly pending = new Map<RpcId, Response>()
  private readonly decoder = new StringDecoder('utf8')
  private nextId = 0
  private buffer = ''
  private error: NativeAgentFailure | undefined
  private closing: Promise<void> | undefined

  /**
   * Attach frame handlers to a newly spawned child.
   * @param process The product-owned child process.
   * @param handle Notification or server-to-client request callback.
   * @param onClosed Signals abrupt loss of the transport to its current turn.
   */
  constructor(
    private readonly process: NativeAgentProcess,
    private readonly handle: (method: string, params: Fields, id?: RpcId) => void,
    private readonly onClosed: (error: NativeAgentFailure) => void,
  ) {
    process.child.stdout.on('data', (chunk: Buffer) => { this.data(this.decoder.write(chunk)) })
    process.child.stdout.once('end', () => {
      this.data(this.decoder.end())
      this.fail(new NativeAgentFailure('PROCESS_EXIT', true))
    })
    process.child.once('error', () => { this.fail(new NativeAgentFailure('PROCESS_EXIT', true)) })
  }

  /**
   * Send a client request and await the correlated response.
   * @param method The app-server method.
   * @param params The method input.
   * @param signal An optional setup cancellation.
   * @returns Untrusted response fields for method-specific validation.
   */
  async request(method: string, params: Fields, signal?: AbortSignal): Promise<unknown> {
    signal?.throwIfAborted()
    if (this.error !== undefined) throw this.error
    const id = ++this.nextId
    const response = Promise.withResolvers<unknown>()
    const abort = (): void => { response.reject(new NativeAgentFailure('TIMEOUT', true)) }
    signal?.addEventListener('abort', abort, { once: true })
    this.pending.set(id, response)
    try {
      this.send({ id, method, params })
      return await response.promise
    } finally {
      this.pending.delete(id)
      signal?.removeEventListener('abort', abort)
    }
  }

  /**
   * Write an explicitly constructed outgoing frame.
   * @param value A protocol frame with no implicit environment or logging.
   */
  send(value: Fields): void {
    if (this.error !== undefined) throw this.error
    this.process.child.stdin.write(JSON.stringify(value) + '\n', (error) => {
      if (error !== null && error !== undefined) this.fail(new NativeAgentFailure('PROCESS_EXIT', true))
    })
  }

  /** End pending requests and reap this owned process. */
  close(): Promise<void> {
    this.fail(new NativeAgentFailure('PROCESS_EXIT', true))
    this.closing ??= this.process.close()
    return this.closing
  }

  private fail(error: NativeAgentFailure): void {
    if (this.error !== undefined) return
    this.error = error
    for (const response of this.pending.values()) response.reject(error)
    this.pending.clear()
    this.onClosed(error)
  }

  private data(chunk: string): void {
    if (this.error !== undefined) return
    this.buffer += chunk
    try {
      let newline = this.buffer.indexOf('\n')
      while (newline >= 0) {
        const line = this.buffer.slice(0, newline).trim()
        this.buffer = this.buffer.slice(newline + 1)
        if (Buffer.byteLength(line) > MAX_FRAME_BYTES) throw new NativeAgentFailure('PROTOCOL')
        if (line !== '') this.frame(fields(JSON.parse(line)))
        newline = this.buffer.indexOf('\n')
      }
      if (Buffer.byteLength(this.buffer) > MAX_FRAME_BYTES) throw new NativeAgentFailure('PROTOCOL')
    } catch (_error) {
      this.fail(new NativeAgentFailure('PROTOCOL', true))
      void this.close().catch(() => undefined)
    }
  }

  private frame(value: Fields): void {
    const candidate = value.id
    const id = typeof candidate === 'string' || typeof candidate === 'number' ? candidate : undefined
    if (typeof value.method === 'string') {
      this.handle(value.method, fields(value.params), id)
      return
    }
    if (id === undefined) throw new NativeAgentFailure('PROTOCOL')
    const response = this.pending.get(id)
    if (response === undefined) return
    if (value.error !== undefined) response.reject(new NativeAgentFailure('PROTOCOL', true))
    else response.resolve(value.result)
  }
}
