/** The Desktop Host's native login attempts and its existing credential-provider integration. */
import { randomUUID } from 'node:crypto'
import type { NativeAgentProvider, NativeAgentProviderStatus, NativeAgentRegion } from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'
import type { NativeAgentDriver } from './service.ts'

export interface NativeAgentKey {
  readonly value: string
  readonly region?: NativeAgentRegion
}

export interface NativeAgentKeys {
  configured(provider: NativeAgentProvider): Promise<boolean>
  resolve(provider: NativeAgentProvider): Promise<NativeAgentKey | undefined>
  set(provider: NativeAgentProvider, key: NativeAgentKey): Promise<void>
  clear(provider: NativeAgentProvider): Promise<void>
}

export type NativeLoginTarget = { readonly kind: 'browser'; readonly url: string }
  | { readonly kind: 'terminal'; readonly executable: string }

export type NativeLogin = {
  readonly target?: NativeLoginTarget
  readonly done: Promise<boolean>
  readonly openWindowsConsole?: () => Promise<void>
  cancel(): Promise<void>
}

/** The Host owns one active native login for each vendor. */
export class NativeAgentLogins {
  private readonly attempts = new Map<NativeAgentProvider, {
    id: string
    readonly controller: AbortController
    readonly start: Promise<NativeLogin>
    terminal?: boolean
  }>()
  private readonly ready = new Set<NativeAgentProvider>()
  private closing = false

  /**
   * @param drivers The native providers mounted in this Host.
   */
  constructor(
    private readonly drivers: Partial<Record<NativeAgentProvider, NativeAgentDriver>>,
    private readonly changed: (provider: NativeAgentProvider) => void = () => {},
  ) {}

  /** Terminal logins are checked through the vendor status until they complete. */
  checking(provider: NativeAgentProvider): boolean {
    return this.attempts.has(provider)
  }

  /**
   * Start the vendor's native login flow. The Desktop Main owns browser and terminal launches.
   * @param provider The selected native vendor.
   * @param method The exact option listed by that vendor.
   * @returns The public attempt ID and optional private launch target.
   */
  async begin(provider: NativeAgentProvider, method: string): Promise<{ loginId: string; target?: NativeLoginTarget }> {
    if (this.closing) throw new NativeAgentFailure('DISABLED')
    if (this.attempts.has(provider)) throw new NativeAgentFailure('BUSY', true)
    const driver = this.drivers[provider]
    const begin = driver?.beginLogin?.bind(driver)
    if (begin === undefined) throw new NativeAgentFailure('UNSUPPORTED')
    this.ready.delete(provider)
    const controller = new AbortController()
    const id = randomUUID()
    const start = begin(method, controller.signal)
    const attempt: { id: string; controller: AbortController; start: Promise<NativeLogin>; terminal?: boolean } = { id, controller, start }
    this.attempts.set(provider, attempt)
    try {
      const login = await start
      if (controller.signal.aborted) {
        await login.cancel()
        throw new NativeAgentFailure('DISABLED')
      }
      attempt.terminal = login.target?.kind === 'terminal' || provider === 'claude-code'
      const finished = (result: boolean): void => {
        if (this.attempts.get(provider)?.id !== id) return
        this.attempts.delete(provider)
        if (result && !controller.signal.aborted) this.ready.add(provider)
        this.changed(provider)
      }
      void login.done.then(finished, () => { finished(false) })
      return { loginId: id, ...(login.target === undefined ? {} : { target: login.target }) }
    } catch (error) {
      if (this.attempts.get(provider)?.id === id) this.attempts.delete(provider)
      throw error
    }
  }

  /**
   * Cancel the matching attempt without disclosing its native authentication data.
   * @param provider The selected native vendor.
   * @param id The public attempt ID.
   */
  async cancel(provider: NativeAgentProvider, id: string): Promise<void> {
    const current = this.attempts.get(provider)
    if (current?.id !== id) return
    this.attempts.delete(provider)
    current.controller.abort()
    const login = await current.start.catch(() => undefined)
    await login?.cancel()
    this.changed(provider)
  }

  /**
   * Use the fixed console fallback when Desktop cannot find Windows Terminal.
   * @param provider The selected vendor.
   * @param id The login attempt currently owned by Desktop.
   */
  async openWindowsConsole(provider: NativeAgentProvider, id: string): Promise<void> {
    const current = this.attempts.get(provider)
    if (current?.id !== id) throw new NativeAgentFailure('INVALID_REQUEST')
    const login = await current.start
    if (login.openWindowsConsole === undefined) throw new NativeAgentFailure('UNSUPPORTED')
    await login.openWindowsConsole()
  }

  /**
   * Apply in-memory login status to a provider probe.
   * @param status The current recorded provider status.
   * @returns A status with the in-progress or accepted login outcome.
   */
  status(status: NativeAgentProviderStatus): NativeAgentProviderStatus {
    const provider = status.providerId
    if (status.state === 'notInstalled' || status.state === 'incompatible' || status.state === 'versionCheckFailed') {
      this.ready.delete(provider)
      return status
    }
    const attempt = this.attempts.get(provider)
    if (attempt !== undefined && (attempt.terminal !== true || status.state !== 'ready')) return { ...status, state: 'checking' }
    if (status.state === 'authRequired') this.ready.delete(provider)
    return this.ready.has(provider) && status.state === 'authUnknown' ? { ...status, state: 'ready' } : status
  }

  /** Cancel owned login attempts during Host shutdown. */
  async close(): Promise<void> {
    this.closing = true
    await Promise.allSettled([...this.attempts].map(([provider, attempt]) => this.cancel(provider, attempt.id)))
  }
}
