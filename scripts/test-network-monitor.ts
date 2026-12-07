/** Sample non-loopback sockets owned by a process tree on macOS and Windows. */

import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { isLoopbackHost } from '../packages/util/http-proxy/src/policy.ts'

const run = promisify(execFile)
const options = { encoding: 'utf8', timeout: 3000 } as const

/** A sampled non-loopback peer and the process that owns its socket. */
export interface ExternalConnection {
  readonly pid: number
  readonly command: string
  readonly peer: string
  readonly protocol?: string
  readonly ancestry?: readonly SampledProcess[]
}

interface SampledProcess {
  readonly pid: number
  readonly parentPid: number
  readonly commandLine?: string
}

function parseProcesses(table: string): Map<number, SampledProcess> {
  const processes = new Map<number, SampledProcess>()
  for (const line of table.split(/\r?\n/u)) {
    const match = /^\s*(\d+)\s+(\d+)(?:[ \t]+(.*))?$/u.exec(line)
    if (match === null) continue
    const pid = Number(match[1])
    const commandLine = match[3]
    processes.set(pid, { pid, parentPid: Number(match[2]), ...(commandLine === undefined ? {} : { commandLine }) })
  }
  return processes
}

/**
 * Select the root and every process whose parent is in the tree.
 * @param root - test runner PID.
 * @param table - `ps -axo pid=,ppid=` output.
 * @returns PIDs to pass to lsof.
 */
export function testProcessTree(root: number, table: string): number[] {
  const children = new Map<number, number[]>()
  for (const { pid, parentPid } of parseProcesses(table).values()) {
    const siblings = children.get(parentPid)
    if (siblings === undefined) children.set(parentPid, [pid])
    else siblings.push(pid)
  }
  const owned = new Set([root])
  for (const pid of owned) for (const child of children.get(pid) ?? []) owned.add(child)
  return [...owned]
}

/**
 * Read connected peers from lsof's process, command, and name fields.
 * @param output - numeric `lsof -F pcnP` output.
 * @returns Non-loopback connections. Listening sockets have no peer.
 */
export function externalConnections(output: string): ExternalConnection[] {
  const found = new Map<string, ExternalConnection>()
  let pid = 0
  let command = ''
  let protocol: string | undefined
  for (const line of output.split('\n')) {
    const field = line[0]
    const value = line.slice(1)
    if (field === 'p') {
      pid = Number(value)
      command = ''
      protocol = undefined
    } else if (field === 'c') {
      command = value
    } else if (field === 'f') {
      protocol = undefined
    } else if (field === 'P') {
      protocol = value
    } else if (field === 'n') {
      const peer = value.split('->')[1]?.split(/\s/u)[0]
      if (peer === undefined || isLoopbackHost(peer.slice(0, peer.lastIndexOf(':')))) continue
      found.set(String(pid) + '/' + (protocol ?? '') + '/' + peer, { pid, command, peer, ...(protocol === undefined ? {} : { protocol }) })
    }
  }
  return [...found.values()]
}

/**
 * Windows netstat exposes remote peers only for TCP. Ignore listeners, UDP endpoints, and
 * other processes even when they share a remote address with the sampled process.
 * @param root Root process of the sampled run.
 * @param processTable Lines of PID, parent PID and executable name (never argv).
 * @param sockets Numeric Windows netstat -ano output.
 * @returns Distinct remote TCP peers attributed to this run.
 */
export function windowsExternalConnections(root: number, processTable: string, sockets: string): ExternalConnection[] {
  const processes = parseProcesses(processTable)
  const owned = new Set(testProcessTree(root, processTable))
  const found = new Map<string, ExternalConnection>()
  for (const row of sockets.split(/\r?\n/u)) {
    const match = /^\s*TCP\s+\S+\s+(\S+)\s+\S+(?:\s+\S+)*\s+(\d+)\s*$/u.exec(row)
    if (match === null) continue
    const peer = match[1]
    if (peer === undefined) continue
    const pid = Number(match[2])
    const split = peer.lastIndexOf(':')
    const port = Number(peer.slice(split + 1))
    if (!owned.has(pid) || !processes.has(pid) || split <= 0 || !/^\d+$/u.test(peer.slice(split + 1))
      || port === 0 || port > 65535 || isLoopbackHost(peer.slice(0, split))) continue
    found.set(String(pid) + '/' + peer, { pid, peer, command: processes.get(pid)?.commandLine ?? 'unknown', protocol: 'TCP' })
  }
  return [...found.values()]
}

async function sampleWindowsConnections(root: number): Promise<ExternalConnection[]> {
  const systemRoot = process.env.SystemRoot
  if (systemRoot === undefined) throw new Error('Cannot sample Windows network: SystemRoot is unavailable')
  const system = join(systemRoot, 'System32')
  const windows = { ...options, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }
  const { stdout: processes } = await run(join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), [
    '-NoProfile', '-NonInteractive', '-Command',
    '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); '
    + '$ErrorActionPreference = "Stop"; '
    + 'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name | '
    + 'ForEach-Object { "{0} {1} {2}" -f $_.ProcessId, $_.ParentProcessId, $_.Name }',
  ], windows)
  const { stdout: sockets } = await run(join(system, 'netstat.exe'), ['-ano'], windows)
  return windowsExternalConnections(root, processes, sockets)
}

async function captureProcessAncestry(
  root: number, processTable: string, connections: readonly ExternalConnection[],
): Promise<ExternalConnection[]> {
  const processes = parseProcesses(processTable)
  const chains = connections.map(({ pid }) => {
    const chain: SampledProcess[] = []
    for (let process = processes.get(pid); process !== undefined; process = processes.get(process.parentPid)) {
      chain.push(process)
      if (process.pid === root) break
    }
    return chain
  })
  const pids = new Set(chains.flatMap(chain => chain.map(process => process.pid)))
  // Read argv only for the matched processes and their ancestors within this run.
  const readArgv = () => run('/bin/ps', ['-ww', '-p', [...pids].join(','), '-o', 'pid=,ppid=,command='], {
    ...options, timeout: 1000,
  })
  // Socket evidence survives a process exit or a failed argv capture.
  const { stdout } = pids.size === 0 ? { stdout: '' } : await readArgv().catch(() => ({ stdout: '' }))
  const live = parseProcesses(stdout)
  return connections.map((connection, index) => ({
    ...connection,
    ancestry: chains[index]?.map((process) => {
      const current = live.get(process.pid)
      return current?.parentPid === process.parentPid ? current : process
    }) ?? [],
  }))
}

/** Format a recorded socket and process ancestry for the keyless test log.
 * @param connection - Socket evidence and any captured ancestry for the test process.
 * @returns A diagnostic suitable for the Vitest failure before it cancels the run.
 */
export function describeExternalConnection(connection: ExternalConnection): string {
  const { command, pid, peer, protocol, ancestry } = connection
  const summary = `${command} (PID ${pid}) -> ${peer}${protocol === undefined ? '' : ` (${protocol})`}`
  const details = ancestry?.map(({ pid, parentPid, commandLine }) => {
    const hasSensitiveArgument = commandLine !== undefined && (
      /\b(?:authorization|[\w-]*(?:password|token|secret|api[-_]?key))\s*=/iu.test(commandLine)
      || /--(?:authorization|[\w-]*(?:password|token|secret|api[-_]?key))\s|:\/\/[^\s/]+@/iu.test(commandLine)
    )
    const argv = hasSensitiveArgument ? '[credential-shaped argument omitted]' : commandLine ?? '[argv unavailable]'
    return `  PID ${pid} PPID ${parentPid} ${argv}`
  }) ?? []
  return [summary, ...details].join('\n')
}

/**
 * Sample the test runner and its descendants, excluding other tests or user processes.
 * @param root - test runner PID.
 * @param withAncestry - On macOS, capture process lineage and command lines for external peers.
 * @returns Observed non-loopback connections.
 */
export async function sampleTestConnections(root: number, withAncestry = false): Promise<ExternalConnection[]> {
  if (process.platform === 'win32') return sampleWindowsConnections(root)
  const { stdout: processTable } = await run('/bin/ps', ['-axo', 'pid=,ppid='], options)
  const owned = testProcessTree(root, processTable).join(',')
  const args = ['-nP', '-a', '-p', owned, '-i', '-F', 'pcnP']
  const readSockets = () => run('/usr/sbin/lsof', args, options).catch((error: unknown) => {
    // A process can exit between ps and lsof. Status 1 with no diagnostic also means no matching sockets.
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 1
      && 'stderr' in error && error.stderr === '' && 'stdout' in error && typeof error.stdout === 'string') {
      return { stdout: error.stdout }
    }
    throw error
  })
  const { stdout } = await readSockets().catch((error: unknown) => {
    // execFile kills lsof with SIGTERM when its timeout expires.
    if (typeof error === 'object' && error !== null && 'killed' in error && error.killed === true
      && 'signal' in error && error.signal === 'SIGTERM') return readSockets()
    throw error
  })
  const connections = externalConnections(stdout)
  return withAncestry && connections.length > 0 ? captureProcessAncestry(root, processTable, connections) : connections
}
