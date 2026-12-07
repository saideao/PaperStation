/** Checks a retired paper turn without signalling processes that do not belong to this Host. */
import { execFile } from 'node:child_process'
import { lstat, readdir, realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { promisify } from 'node:util'
import type { NativeAgentSidebarProcess } from '@paperpanel/schemas/native-agents'
import { NativeAgentFailure } from './failure.ts'

const inspect = promisify(execFile)

const SPOTLIGHT_BINARIES = '/System/Library/Frameworks/CoreServices.framework/Versions/A/Frameworks/Metadata.framework/Versions/A/Support/'
const SPOTLIGHT_NAMES = new Set(['mdworker', 'mdworker_shared'])
const COPY_RELEASE_GRACE_MS = 750
const COPY_INSPECTION_INTERVAL_MS = 100
const DETACHED_EXIT_GRACE_MS = 1_000

async function lsof(args: string[], signal?: AbortSignal): Promise<string> {
  const { stdout, stderr } = await inspect('/usr/sbin/lsof', ['-nP', ...args], { timeout: 3_000, signal }).catch((error: unknown) => {
    const result = error as { code?: number; stdout?: string; stderr?: string }
    if (result.code !== 1 || result.stdout === undefined || result.stderr === undefined) throw new NativeAgentFailure('PROCESS_EXIT', true)
    return { stdout: result.stdout, stderr: result.stderr }
  })
  if (stderr !== '') throw new NativeAgentFailure('PROCESS_EXIT', true)
  return stdout
}

async function verifiedSpotlightReaders(candidates: NativeAgentSidebarProcess[], signal?: AbortSignal): Promise<Set<number>> {
  if (candidates.length === 0) return new Set()
  const expected = new Map(candidates.map(({ pid, name }) => [pid, SPOTLIGHT_BINARIES + name]))
  const stdout = await lsof(['-a', '-p', [...expected.keys()].join(','), '-d', 'txt', '-F0pn'], signal).catch(() => '')
  const readers = new Set<number>()
  // The first text entry is the executable. Later entries can be mappings of arbitrary files.
  for (const match of stdout.matchAll(/^p([1-9][0-9]{0,8})\0\nftxt\0n([^\0]+)\0$/gmu)) {
    const pid = Number(match[1])
    if (expected.get(pid) === match[2]) readers.add(pid)
  }
  return readers
}

/**
 * Check for open files, mappings, and working directories in a retired copy.
 * @param folder Canonical Host-only directory after moving the turn out of its writable path.
 * @param signal Optional deadline shared by the occupancy and Spotlight checks.
 * @returns Bounded process diagnostics, excluding verified Spotlight workers holding only read descriptors.
 */
export async function sidebarCopyOccupants(folder: string, signal?: AbortSignal): Promise<NativeAgentSidebarProcess[]> {
  if (process.platform !== 'darwin') return []
  const stdout = await lsof(['-F0pca', '+D', folder], signal)
  if (stdout === '') return []
  const processes: { process: NativeAgentSidebarProcess; readOnly: boolean; hasDescriptor: boolean }[] = []
  for (const line of stdout.trimEnd().split('\n')) {
    const entry = /^p([1-9][0-9]{0,8})\0c([^\0]+)\0$/u.exec(line)
    if (entry !== null) {
      const name = entry[2]?.replace(/[^a-zA-Z0-9 _.@()+-]/gu, '?').slice(0, 64) ?? ''
      processes.push({ process: { pid: Number(entry[1]), name }, readOnly: true, hasDescriptor: false })
      continue
    }
    const current = processes.at(-1)
    if (current === undefined || !/^f[^\0]+\0(?:a[^\0]*\0)?$/u.test(line)) throw new NativeAgentFailure('PROCESS_EXIT', true)
    current.hasDescriptor = true
    current.readOnly &&= /^f[0-9]+\0ar\0$/u.test(line)
  }
  const readers = await verifiedSpotlightReaders(processes.filter(({ process, readOnly, hasDescriptor }) =>
    hasDescriptor && readOnly && SPOTLIGHT_NAMES.has(process.name)).map(entry => entry.process), signal)
  return processes.filter(({ process }) => !readers.has(process.pid)).slice(0, 8).map(entry => entry.process)
}

/**
 * Give external holders a short window to release a copy after the Host's CLI processes have exited.
 * @param folder Canonical sealed directory.
 * @returns Its last confirmed occupants, or an empty list if the copy was released.
 */
export async function waitForSidebarCopyRelease(folder: string): Promise<readonly NativeAgentSidebarProcess[]> {
  let occupants = await sidebarCopyOccupants(folder)
  if (occupants.length === 0) return occupants
  const deadline = AbortSignal.timeout(COPY_RELEASE_GRACE_MS)
  while (occupants.length > 0) {
    try {
      await pause(COPY_INSPECTION_INTERVAL_MS, undefined, { signal: deadline })
      occupants = await sidebarCopyOccupants(folder, deadline)
    } catch (error) {
      if (deadline.aborted) return occupants
      throw error
    }
  }
  return occupants
}

const WINDOWS_GENERIC_READ = 0x80000000
const WINDOWS_OPEN_EXISTING = 3
const WINDOWS_BACKUP_SEMANTICS = 0x02000000
const WINDOWS_OPEN_REPARSE_POINT = 0x00200000
const WINDOWS_SHARING_VIOLATION = 32
const WINDOWS_LOCK_VIOLATION = 33

async function loadWindowsCopyProbe() {
  const { default: koffi } = await import('koffi')
  const kernel = koffi.load('kernel32.dll')
  const open = kernel.func('void * __stdcall CreateFileW(str16, uint32_t, uint32_t, void *, uint32_t, uint32_t, void *)')
  const close = kernel.func('int32_t __stdcall CloseHandle(void *)')
  const error = kernel.func('uint32_t __stdcall GetLastError()')
  return (path: string): boolean => {
    // No sharing. An existing read, write or delete handle vetoes this open even if that handle allows deletion.
    const handle: unknown = open(path, WINDOWS_GENERIC_READ, 0, null, WINDOWS_OPEN_EXISTING,
      WINDOWS_BACKUP_SEMANTICS | WINDOWS_OPEN_REPARSE_POINT, null)
    if (handle == null || BigInt.asIntN(64, koffi.address(handle)) === -1n) {
      const code: unknown = error()
      if (code === WINDOWS_SHARING_VIOLATION || code === WINDOWS_LOCK_VIOLATION) return false
      // Unknown status is not evidence that the path is safe to retire.
      throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE', true)
    }
    if (close(handle) === 0) throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE', true)
    return true
  }
}

let windowsCopyProbe: ReturnType<typeof loadWindowsCopyProbe> | undefined

async function windowsCopyReleased(folder: string, signal?: AbortSignal): Promise<boolean> {
  const canOpen = await (windowsCopyProbe ??= loadWindowsCopyProbe())
  const pending = [folder]
  while (pending.length > 0) {
    signal?.throwIfAborted()
    const path = pending.pop()
    if (path === undefined) continue
    const info = await lstat(path)
    if ((!info.isDirectory() && !info.isFile()) || await realpath(path) !== path) {
      throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE', true)
    }
    if (!canOpen(path)) return false
    if (info.isDirectory()) for (const name of await readdir(path)) pending.push(join(path, name))
  }
  return true
}

/**
 * On Windows, require an exclusive open of every entry before renaming, reading
 * or deleting a retired copy. Never inspect file contents or stop foreign holders.
 * @param folder Canonical private turn copy.
 * @throws When the copy is still in use or Windows cannot verify it.
 */
export async function assertWindowsSidebarCopyReleased(folder: string): Promise<void> {
  try {
    if (await windowsCopyReleased(folder)) return
    const deadline = AbortSignal.timeout(COPY_RELEASE_GRACE_MS)
    do {
      await pause(COPY_INSPECTION_INTERVAL_MS, undefined, { signal: deadline })
    } while (!await windowsCopyReleased(folder, deadline))
  } catch {
    throw new NativeAgentFailure('WORKSPACE_UNAVAILABLE', true)
  }
}

/**
 * Stop only current descendants of the child launched by this Host. The group supervisor
 * handles its own group. Paths returned by lsof alone are insufficient authority to signal a PID.
 * @param supervisor PID of the still-owned direct child.
 * @returns Verified off-group descendants that were signalled.
 */
export async function stopSidebarDescendants(supervisor: number): Promise<readonly number[]> {
  const { stdout } = await inspect('/bin/ps', ['-axo', 'pid=,ppid=,pgid=,lstart='], { timeout: 1_000 })
  const rows = stdout.trimEnd().split('\n').map((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S.*)$/u.exec(line)
    if (match === null) throw new NativeAgentFailure('PROCESS_EXIT', true)
    return { pid: Number(match[1]), parent: Number(match[2]), group: Number(match[3]), started: match[4] }
  })
  if (!rows.some(row => row.pid === supervisor && row.parent === process.pid && row.group === supervisor)) return []
  const byParent = Map.groupBy(rows, row => row.parent)
  const byPid = new Map(rows.map(row => [row.pid, row]))
  const descendants = new Set([supervisor])
  const queue = [supervisor]
  for (const parent of queue) {
    for (const row of byParent.get(parent) ?? []) {
      if (descendants.has(row.pid)) continue
      descendants.add(row.pid)
      queue.push(row.pid)
    }
  }
  const stopped: number[] = []
  for (const pid of queue.reverse()) {
    const row = byPid.get(pid)
    if (row === undefined || row.pid <= 1 || row.group === supervisor) continue
    let current: string
    try {
      current = (await inspect('/bin/ps', ['-p', String(row.pid), '-o', 'ppid=,lstart='], { timeout: 1_000 })).stdout
    } catch (error) {
      if ((error as { code?: number; stdout?: string }).code === 1 && (error as { stdout?: string }).stdout === '') continue
      throw error
    }
    if (current.trim().replace(/\s+/gu, ' ') !== `${row.parent} ${row.started}`.replace(/\s+/gu, ' ')) continue
    try {
      process.kill(row.pid, 'SIGKILL')
      stopped.push(row.pid)
    } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error }
  }
  return stopped
}

/**
 * Confirm that signalled off-group descendants have left after the CLI group is stopped.
 * @param pids PIDs returned by stopSidebarDescendants.
 */
export async function waitForSidebarDescendantExit(pids: readonly number[]): Promise<void> {
  const remaining = new Set(pids)
  const until = performance.now() + DETACHED_EXIT_GRACE_MS
  while (remaining.size > 0) {
    for (const pid of remaining) {
      try { process.kill(pid, 0) }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error
        remaining.delete(pid)
      }
    }
    if (remaining.size === 0) return
    if (performance.now() >= until) throw new NativeAgentFailure('PROCESS_EXIT', true)
    await pause(25)
  }
}
