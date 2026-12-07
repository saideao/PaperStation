import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, mkdtempSync, realpathSync } from 'node:fs'
import { readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'

const SESSION_DIRECTORY = /^paperstation-session-([1-9]\d{0,9})-[a-zA-Z0-9]{6}$/u

/** An indeterminate or reused PID is treated as live. Signal 0 only checks existence. */
function retiredHost(pid: number): boolean {
  if (pid === process.pid || pid > 0x7fffffff) return false
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH'
  }
}

function assertPhysicalDirectory(path: string): void {
  if (!lstatSync(path).isDirectory() || realpathSync.native(path) !== path) {
    throw new Error('PaperStation session temporary directory was replaced')
  }
}

/** Private host-owned scratch directories, allocated only when a session uses one. */
export class SessionTempDirectories {
  private readonly root: string
  private readonly paths = new Map<string, string>()

  constructor(home: string, temporaryRoot = tmpdir()) {
    // Isolate other product profiles and test copies even when they share an OS temp volume.
    const scope = createHash('sha256').update(realpathSync.native(home)).digest('hex').slice(0, 24)
    this.root = join(realpathSync.native(temporaryRoot), 'paperstation-agent-scratch-' + scope)
    mkdirSync(this.root, { recursive: true, mode: 0o700 })
    assertPhysicalDirectory(this.root)
  }

  /** Return the session's physical scratch directory, replacing a directory removed after a prior turn. */
  forSession(id: string): string {
    const existing = this.paths.get(id)
    if (existing !== undefined && lstatSync(existing, { throwIfNoEntry: false }) !== undefined) {
      assertPhysicalDirectory(existing)
      return existing
    }
    assertPhysicalDirectory(this.root)
    const path = mkdtempSync(join(this.root, `paperstation-session-${process.pid}-`))
    this.paths.set(id, path)
    return path
  }

  /** Remove orphaned session directories in this profile's own temp root. */
  async removeOrphans(): Promise<void> {
    assertPhysicalDirectory(this.root)
    for (const entry of await readdir(this.root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const match = SESSION_DIRECTORY.exec(entry.name)
      if (match === null || !retiredHost(Number(match[1]))) continue
      const path = join(this.root, entry.name)
      const current = lstatSync(path, { throwIfNoEntry: false })
      if (current?.isDirectory() && retiredHost(Number(match[1]))) await rm(path, { recursive: true, force: true })
    }
  }

  /** Release a forgotten session after its processes have stopped. */
  async remove(id: string): Promise<void> {
    const path = this.paths.get(id)
    if (path === undefined) return
    assertPhysicalDirectory(this.root)
    this.paths.delete(id)
    await rm(path, { recursive: true, force: true })
  }

  /** Release the remaining directories after the Host shuts down its sessions. */
  async close(): Promise<void> {
    await Promise.allSettled([...this.paths.keys()].map(id => this.remove(id)))
  }
}

/**
 * Render the Host-owned scratch path for the agent.
 * @param directory Scratch path for this turn.
 * @param exported Whether tools also receive this path in their environment.
 * @returns The scratch directory instruction.
 */
export function describeSessionTemp(directory: string, exported = true): string {
  const binding = exported ? ' (TMPDIR)' : ''
  return `Temporary directory for this turn${binding}: ${JSON.stringify(directory)}. Use it for scratch files.`
}

/** Install the host scratch directory in dsh prompts and tool policies. */
export function installSessionTempContext(ctx: Context, home: string): SessionTempDirectories {
  const directories = new SessionTempDirectories(home)
  ctx.sandboxPolicy.setSessionTempDirectory(session => directories.forSession(session.id))
  ctx.on('session/disposed', (session) => {
    void directories.remove(session.id).catch((error: unknown) => { ctx.logger.warn('PaperStation scratch cleanup failed', error) })
  })
  ctx.systemPrompt.context({
    name: 'paperstation:session-temp',
    order: ctx.systemPrompt.getContextOrder('SANDBOX_POLICY'),
    required: true,
    interpolate: false,
    text: ({ agent }) => {
      if (agent === undefined) return ''
      const policy = ctx.sandboxPolicy.resolve({ session: agent.session })
      if (policy.tempDirectory === undefined) return ''
      return describeSessionTemp(policy.tempDirectory)
    },
  })
  return directories
}
