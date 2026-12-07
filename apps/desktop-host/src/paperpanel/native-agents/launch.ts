/** Start owned, non-interactive protocol processes without placing environment values in argv. */
import { execFile, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { isAbsolute } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { OwnedCliProcess } from '@paperpanel/cli-runtime'
import { NativeAgentFailure } from './failure.ts'
import { stopSidebarDescendants, waitForSidebarDescendantExit } from './sidebar-process.ts'

const inspect = promisify(execFile)

const PRIVATE_ENV = /^(?:PAPERPANEL_|DSH_|ELECTRON_|RAFT_|SLOCK_|NODE_OPTIONS$|NODE_PATH$|npm_|pnpm_)/i

export interface NativeAgentLaunch {
  readonly executable: string
  readonly args: readonly string[]
  readonly environment?: Readonly<Record<string, string>>
  readonly removeEnvironment?: readonly string[]
  readonly apiKey?: string
}

export interface NativeAgentProcess {
  readonly child: ChildProcessWithoutNullStreams
  close(): Promise<void>
}

export interface NativePaperLaunch {
  readonly sandbox?: string
  readonly tempDirectory: string
  readonly leasePath?: string
  readonly registerProcess?: (owned: Pick<NativeAgentProcess, 'close'>) => void
}

/**
 * Resolve the test command only inside an opted-in, non-release test copy.
 * @param pathname Path to the synthetic Node process.
 * @param env Test-copy launcher flags.
 * @returns A Node command for a test fixture, if enabled.
 */
export function fixtureLaunch(pathname: string | undefined, env: NodeJS.ProcessEnv): NativeAgentLaunch | undefined {
  if (env.PAPERPANEL_RELEASE === '1' || env.PAPERPANEL_TEST_COPY !== '1'
    || env.PAPERPANEL_NATIVE_AGENTS_FIXTURE_MODE !== '1' || pathname === undefined || !isAbsolute(pathname)) return undefined
  return { executable: process.execPath, args: [pathname] }
}

/** @returns The bundled group leader used by the Desktop Host on POSIX. */
export function nativeAgentSupervisorPath(): string | undefined {
  if (process.platform === 'win32') return undefined
  // Source tests load the TypeScript entry directly. The Desktop Host bundles this module into lib/index.js.
  return fileURLToPath(new URL(
    import.meta.url.endsWith('.ts') ? './supervisor.ts' : './paperpanel/native-agent-supervisor.js', import.meta.url,
  ))
}

/**
 * Observe the POSIX group recorded by our supervisor, without signalling anything.
 * @param pid Its saved process group ID.
 * @returns Whether a process still belongs to the group.
 */
export async function nativeAgentGroupAlive(pid: number): Promise<boolean> {
  const { stdout } = await inspect('/bin/ps', ['-axo', 'pgid='], { encoding: 'utf8', timeout: 300 })
  return stdout.trim().split(/\s+/u).includes(String(pid))
}

async function waitForEmptyGroup(pid: number): Promise<void> {
  const deadline = Date.now() + 1_000
  do {
    if (!await nativeAgentGroupAlive(pid)) return
    await pause(30)
  } while (Date.now() < deadline)
  throw new NativeAgentFailure('PROCESS_EXIT')
}

/**
 * Start one provider process in an owned process group or Windows Job.
 * @param spec The program and literal args chosen by the Host.
 * @param cwd Canonical working directory.
 * @param paper For a paper turn, use its approved outer sandbox and verify the entire group exited.
 * @returns The owned process and its idempotent close operation.
 */
export function launchNativeAgent(
  spec: NativeAgentLaunch, cwd: string, paper?: NativePaperLaunch,
): NativeAgentProcess {
  if (!isAbsolute(spec.executable)) throw new NativeAgentFailure('NOT_INSTALLED')
  const remove = new Set(spec.removeEnvironment?.map(name => name.toUpperCase()))
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !PRIVATE_ENV.test(name) && !remove.has(name.toUpperCase())))
  for (const [name, value] of Object.entries(spec.environment ?? {})) {
    if (process.platform === 'win32') {
      const existing = Object.keys(env).find(candidate => candidate.toUpperCase() === name.toUpperCase())
      if (existing !== undefined) Reflect.deleteProperty(env, existing)
    }
    env[name] = value
  }
  const tempDirectory = paper?.tempDirectory
  if (tempDirectory !== undefined) {
    if (process.platform === 'win32') {
      for (const name of Object.keys(env)) {
        if (['TMPDIR', 'TMP', 'TEMP'].includes(name.toUpperCase())) Reflect.deleteProperty(env, name)
      }
    }
    Object.assign(env, { TMPDIR: tempDirectory, TEMP: tempDirectory, TMP: tempDirectory })
  }
  if (spec.executable === process.execPath && process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1'
  const owned = new OwnedCliProcess(() => {})
  const supervisor = nativeAgentSupervisorPath()
  if (supervisor !== undefined && process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1'
  const command = paper?.sandbox === undefined ? [spec.executable, ...spec.args] : ['/usr/bin/sandbox-exec', '-p', paper.sandbox, '--',
    ...(spec.executable === process.execPath && process.versions.electron ? ['/usr/bin/env', 'ELECTRON_RUN_AS_NODE=1'] : []),
    spec.executable, ...spec.args]
  const [executable, ...args] = command
  if (executable === undefined) throw new NativeAgentFailure('NOT_INSTALLED')
  const lease = paper?.leasePath === undefined ? [] : ['--paper-turn-lease', paper.leasePath]
  const child = supervisor === undefined ? owned.spawnWithEnvironment(executable, args, cwd, env)
    : owned.spawnWithEnvironment(process.execPath, [supervisor, ...lease, executable, ...args], cwd, env, true)
  // Protocol writers surface failure through the transport. A closed pipe still emits a Node error event.
  child.stdin.on('error', () => {})
  let closing: Promise<void> | undefined
  const connection = {
    child,
    close() {
      closing ??= (async () => {
        let descendants: readonly number[] = []
        try {
          if (paper !== undefined && process.platform === 'darwin' && child.pid !== undefined
            && child.exitCode === null && child.signalCode === null) {
            descendants = await stopSidebarDescendants(child.pid)
          }
        } finally {
          child.stdin.end()
          if (child.connected) child.disconnect()
          await owned.reap()
        }
        if (paper !== undefined && supervisor !== undefined && child.pid !== undefined) {
          await Promise.all([waitForEmptyGroup(child.pid), waitForSidebarDescendantExit(descendants)])
        }
      })()
      return closing
    },
  }
  paper?.registerProcess?.(connection)
  return connection
}
