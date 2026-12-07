/** PaperStation's version notice uses one bounded request and keeps all download addresses in the main process. */
import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { parse } from 'semver'
import type { DesktopVersionNotice, DesktopVersionNoticeResult } from '@deepseek-ai/dsh-client-ui-settings-general/types'

/** The only production endpoint consulted by the version reminder. */
export const VERSION_NOTICE_URL = 'https://paperstation.app/latest.json'
const MAX_RESPONSE_BYTES = 16_384
const TIMEOUT_MS = 3_000
const INITIAL_DELAY_MS = 10_000
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1_000
const RELEASE_PATH = '/saideao/PaperStation/releases'

type Platform = 'darwin' | 'win32'
type Notice = DesktopVersionNotice & { readonly download: string }

function supportedVersion(input: unknown) {
  if (typeof input !== 'string') return null
  const version = parse(input)
  if (version === null) return null
  const canonical = version.build.length === 0 ? version.version : version.version + '+' + version.build.join('.')
  return input === canonical ? version : null
}

function downloadAddress(input: unknown): string | undefined {
  if (typeof input !== 'string' || input.trim() !== input) return
  const url = URL.parse(input)
  if (url === null || url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.port !== '') return
  if (url.hostname === 'paperstation.app' || (url.hostname === 'github.com'
    && (url.pathname === RELEASE_PATH || url.pathname.startsWith(RELEASE_PATH + '/')))) return url.href
}

/** Select a loopback fixture in a test copy.
 * @param input - Explicit HTTP fixture URL, with a port and the same pathname as production.
 * @returns A loopback endpoint, or undefined when no valid fixture is configured.
 */
export function versionNoticeFixture(input: string | undefined): URL | undefined {
  if (input === undefined) return
  const url = URL.parse(input)
  if (url?.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port !== '' && url.pathname === '/latest.json'
    && url.username === '' && url.password === '' && url.search === '' && url.hash === '') return url
}

function parseNotice(value: unknown, platform: Platform): Notice | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)
    || Object.keys(value).some(key => key !== 'version' && key !== 'mac' && key !== 'win' && key !== 'notes')
    || !('version' in value) || !('mac' in value) || !('win' in value)) return
  const version = supportedVersion(value.version)
  const mac = downloadAddress(value.mac)
  const win = downloadAddress(value.win)
  if (version === null || mac === undefined || win === undefined) return
  const rawNotes = 'notes' in value ? value.notes : undefined
  if (rawNotes !== undefined && typeof rawNotes !== 'string') return
  const notes = rawNotes?.trim() ?? ''
  return { version: version.version, download: platform === 'darwin' ? mac : win, ...(notes === '' ? {} : { notes }) }
}

async function fetchNotice(endpoint: URL, signal: AbortSignal): Promise<unknown> {
  const request = endpoint.protocol === 'https:' ? httpsRequest : httpRequest
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    // Node's one-shot socket has no Chromium session, cookies, User-Agent or redirect handling.
    request(endpoint, { method: 'GET', agent: false, maxHeaderSize: 8192, signal }, resolve)
      .once('error', reject).end()
  })
  const status = response.statusCode ?? 0
  if (status < 200 || status >= 300 || Number(response.headers['content-length']) > MAX_RESPONSE_BYTES) {
    response.destroy()
    return undefined
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_RESPONSE_BYTES) return undefined
    chunks.push(chunk)
  }
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
  return value
}

/** Process-owned scheduling, pending reminder and fixed-address download action. */
export class VersionNotice {
  private readonly seen = new Set<string>()
  private readonly lifetime = new AbortController()
  private pending: Notice | undefined
  private checking: Promise<DesktopVersionNoticeResult> | undefined
  private manualCheckRequested = false
  private opening = false
  private initial: ReturnType<typeof setTimeout> | undefined
  private interval: ReturnType<typeof setInterval> | undefined

  /**
   * @param endpoint - Fixed production URL or previously validated test loopback address.
   * @param currentVersion - Installed version used for SemVer precedence.
   * @param platform - The download target for this Desktop process.
   * @param changed - Publishes a redacted pending reminder to the owning renderer.
   * @param openExternal - Opens a validated download address through the OS.
   */
  constructor(
    private readonly endpoint: URL | undefined,
    private readonly currentVersion: string,
    private readonly platform: Platform,
    private readonly changed: (notice: DesktopVersionNotice | undefined) => void,
    private readonly openExternal: (url: string) => Promise<void>,
  ) {}

  /** @returns The pending reminder without its private download address. */
  get notice(): DesktopVersionNotice | undefined {
    const pending = this.pending
    if (pending === undefined) return
    return { version: pending.version, ...(pending.notes === undefined ? {} : { notes: pending.notes }) }
  }

  /** Start a passive check after startup, then repeat on a daily timer. */
  start(): void {
    if (this.endpoint === undefined || this.initial !== undefined || this.lifetime.signal.aborted) return
    this.initial = setTimeout(() => {
      void this.check()
      this.interval = setInterval(() => { void this.check() }, CHECK_INTERVAL_MS)
      this.interval.unref()
    }, INITIAL_DELAY_MS)
    this.initial.unref()
  }

  /**
   * @param trigger - A user request may show a previously dismissed reminder again.
   * @returns The outcome shared by concurrent manual and scheduled checks.
   */
  check(trigger: 'automatic' | 'manual' = 'automatic'): Promise<DesktopVersionNoticeResult> {
    if (trigger === 'manual') this.manualCheckRequested = true
    if (this.checking !== undefined) return this.checking
    this.checking = this.runCheck().finally(() => {
      this.checking = undefined
      this.manualCheckRequested = false
    })
    return this.checking
  }

  private async runCheck(): Promise<DesktopVersionNoticeResult> {
    const current = supportedVersion(this.currentVersion)
    if (this.endpoint === undefined || current === null || this.lifetime.signal.aborted) return { kind: 'failed' }
    try {
      const signal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(TIMEOUT_MS)])
      const notice = parseNotice(await fetchNotice(this.endpoint, signal), this.platform)
      if (notice === undefined || signal.aborted) return { kind: 'failed' }
      if (current.compare(notice.version) >= 0) return { kind: 'current' }
      if (this.manualCheckRequested || !this.seen.has(notice.version)) {
        this.seen.add(notice.version)
        this.pending = notice
        this.changed(this.notice)
      }
      return { kind: 'available', version: notice.version }
    } catch (_error) {
      // Scheduled checks never surface network or validation errors.
      return { kind: 'failed' }
    }
  }

  /** @param version - The renderer's pending notice identity. */
  dismiss(version: unknown): void {
    if (this.pending === undefined || this.pending.version !== version) return
    this.pending = undefined
    this.changed(undefined)
  }

  /** @param version - The displayed identity. The renderer cannot provide a URL. */
  async download(version: unknown): Promise<void> {
    const pending = this.pending
    if (pending === undefined || pending.version !== version || this.opening) return
    this.opening = true
    try {
      await this.openExternal(pending.download)
      this.dismiss(version)
    } finally { this.opening = false }
  }

  /** Stop timers and abort the one in-flight request. */
  dispose(): void {
    if (this.initial !== undefined) clearTimeout(this.initial)
    if (this.interval !== undefined) clearInterval(this.interval)
    this.lifetime.abort()
  }
}
