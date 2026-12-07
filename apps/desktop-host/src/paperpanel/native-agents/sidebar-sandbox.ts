/** Build the macOS write policy for a supervised paper assistant process. */
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import type { NativeAgentProvider } from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'

const PROXY_KEYS = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy'] as const
const PROXY_SCHEMES = new Map([['http:', 80], ['https:', 443], ['socks:', 1080], ['socks4:', 1080],
  ['socks4a:', 1080], ['socks5:', 1080], ['socks5h:', 1080]])
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const CODEX_DATABASES = ['state_5', 'logs_2', 'goals_1', 'memories_1', 'memories_v2_1', 'queue_1', 'thread_history_1']
const SQLITE_SUFFIXES = ['', '-wal', '-shm', '-journal']

interface SidebarSandboxInput {
  readonly provider: NativeAgentProvider
  readonly workspace: string
  readonly runtime: string
  readonly paperRoot: string
  readonly sessionRoot?: string
  readonly mcpPort: number
  readonly env: NodeJS.ProcessEnv
}

/** Maximum length before Claude starts abbreviating its project directory name. */
export const CLAUDE_PROJECT_NAME_LIMIT = 200

function pathRule(kind: 'literal' | 'subpath', path: string): string {
  if (!isAbsolute(path) || /[\u0000-\u001f\u007f]/u.test(path)) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
  return `(${kind} ${JSON.stringify(path)})`
}

function proxyPorts(env: NodeJS.ProcessEnv): number[] {
  const ports = new Set<number>()
  for (const key of PROXY_KEYS) {
    const value = env[key]?.trim()
    if (!value) continue
    let url: URL
    try { url = new URL(value.includes('://') ? value : 'http://' + value) } catch (error) {
      if (error instanceof TypeError) continue
      throw error
    }
    const fallback = PROXY_SCHEMES.get(url.protocol)
    if (fallback === undefined || !LOCAL_HOSTS.has(url.hostname)) continue
    const port = url.port === '' ? fallback : Number(url.port)
    if (port > 0) ports.add(port)
  }
  return [...ports]
}

/**
 * Resolve the per-turn sandbox profile. Windows continues to use the provider's own process policy.
 * @param input Host-owned canonical directories, provider selection, and the trusted startup environment.
 * @returns A macOS profile, or undefined on Windows.
 */
export function sidebarSandbox(input: SidebarSandboxInput): string | undefined {
  if (process.platform === 'win32') return undefined
  if (process.platform !== 'darwin' || input.provider === 'codebuddy') throw new NativeAgentFailure('UNSUPPORTED')
  if (!Number.isInteger(input.mcpPort) || input.mcpPort < 1 || input.mcpPort > 65_535) throw new NativeAgentFailure('INVALID_REQUEST')
  const home = homedir()
  const writes = [pathRule('subpath', input.workspace), pathRule('subpath', input.runtime), pathRule('literal', '/dev/null')]
  if (input.provider === 'codex') {
    const state = join(home, '.codex')
    for (const name of ['sessions', 'tmp', 'thread-writer-locks', 'shell_snapshots']) writes.push(pathRule('subpath', join(state, name)))
    for (const name of ['installation_id', 'auth.json']) writes.push(pathRule('literal', join(state, name)))
    for (const database of CODEX_DATABASES) {
      for (const suffix of SQLITE_SUFFIXES) writes.push(pathRule('literal', join(state, database + '.sqlite' + suffix)))
    }
  } else {
    const state = join(home, '.claude')
    const projectName = (input.sessionRoot ?? input.workspace).replace(/[^a-zA-Z0-9-]/gu, '-')
    if (projectName.length >= CLAUDE_PROJECT_NAME_LIMIT) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE')
    for (const path of [join('projects', projectName), 'debug', 'backups']) writes.push(pathRule('subpath', join(state, path)))
    for (const path of ['.claude.json', '.claude.json.backup', '.claude.json.lock']) writes.push(pathRule('literal', join(home, path)))
  }
  const loopback = new Set([input.mcpPort, ...proxyPorts(input.env)])
  const writable = writes.join(' ')
  return [
    '(version 1)',
    '(allow default)',
    '(deny appleevent-send)',
    '(deny job-creation)',
    '(deny mach-lookup (global-name "com.apple.coreservices.launchservicesd" "com.apple.coreservices.quarantine-resolver") (global-name-prefix "com.apple.lsd."))',
    '(deny process-exec (literal "/usr/bin/osascript") (literal "/usr/bin/open") (literal "/bin/launchctl") (literal "/usr/bin/automator") (literal "/usr/bin/shortcuts"))',
    `(deny process-exec ${writable})`,
    '(deny file-write*)',
    `(allow file-write* ${writable})`,
    '(deny file-link)',
    `(deny file-read* file-write* ${pathRule('subpath', input.paperRoot)})`,
    '(deny network*)',
    '(allow network-outbound (literal "/private/var/run/mDNSResponder") (remote tcp "*:443"))',
    ...[...loopback].map(port => `(allow network-outbound (remote tcp "localhost:${port}"))`),
  ].join('\n')
}
