/**
 * PaperPanel: pending paper requests to the Desktop Host. No Electron imports: host-process.ts also runs
 * in the plain-Node packaging scripts.
 */

import type { ChildProcess } from 'node:child_process'

const REQUEST_TIMEOUT_MS = 180_000

/** Pending Host requests of one Host process. */
export class PaperPanelHostRequests {
  private nextId = 1
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()

  /**
   * Settle a Host reply.
   * @param message - one IPC message from the Host.
   * @returns whether it was a PaperPanel reply (consumed here).
   */
  settle(message: unknown): boolean {
    if (typeof message !== 'object' || message === null || !('type' in message) || message.type !== 'paperpanel') return false
    const reply = message as { requestId?: unknown; ok?: unknown; value?: unknown; error?: unknown }
    if (typeof reply.requestId !== 'number') return true
    const request = this.pending.get(reply.requestId)
    if (request === undefined) return true
    this.pending.delete(reply.requestId)
    if (reply.ok === true) request.resolve(reply.value)
    else request.reject(new Error(typeof reply.error === 'string' ? reply.error : 'paperpanel: request failed'))
    return true
  }

  /**
   * Ask the Host.
   * @param child - Host process, when running.
   * @param op - operation name.
   * @param args - operation arguments (JSON).
   * @returns the Host's answer.
   */
  request(child: ChildProcess | undefined, op: string, args: Record<string, unknown>): Promise<unknown> {
    if (child === undefined || !child.connected) return Promise.reject(new Error('paperpanel: Host is unavailable'))
    const requestId = this.nextId++
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        reject(new Error('paperpanel: Host request timed out'))
      }, REQUEST_TIMEOUT_MS)
      this.pending.set(requestId, {
        resolve: (value) => { clearTimeout(timer); resolve(value) },
        reject: (error) => { clearTimeout(timer); reject(error) },
      })
      child.send({ type: 'paperpanel', requestId, op, args }, (error) => {
        if (error === null) return
        this.pending.delete(requestId)
        clearTimeout(timer)
        reject(error)
      })
    })
  }
}
