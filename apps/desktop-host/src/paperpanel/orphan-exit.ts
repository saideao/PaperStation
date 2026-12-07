/**
 * PaperPanel: the Host leaves when the desktop shell that started it is gone. A clean quit sends `shutdown`; a crash
 * or a forced kill of the shell only closes the IPC channel, or, for a shell started without one, reparents the Host.
 * Either way the Host shuts down, and if a plugin's shutdown hangs (a conversion stuck in a blocking read, say) it
 * exits anyway after a grace period instead of lingering as a background process.
 */

export interface OrphanExitOptions {
  /** How often the parent process is checked. */
  intervalMs?: number
  /** How long the normal shutdown may take once the parent is gone. */
  graceMs?: number
  /** Pid of the shell that started this process. */
  parentPid?: number
  /** Ends the process; tests replace it. */
  exit?: (code: number) => void
}

/** @returns whether the process with this pid still exists (a permission error means it does). */
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM' }
}

/**
 * Watch for the parent going away and shut down when it does.
 * @param stop - the Host's normal shutdown; called once.
 * @returns a function that stops watching.
 */
export function exitWhenOrphaned(stop: () => Promise<void>, options: OrphanExitOptions = {}): () => void {
  const { intervalMs = 2_000, graceMs = 10_000, parentPid = process.ppid, exit = (code: number) => process.exit(code) } = options
  let gone = false
  const leave = (): void => {
    if (gone) return
    gone = true
    clearInterval(poll)
    setTimeout(() => { exit(0) }, graceMs).unref()
    void stop().catch((error: unknown) => { console.error(error) })
  }
  const poll = setInterval(() => { if (process.ppid !== parentPid || !alive(parentPid)) leave() }, intervalMs)
  poll.unref()
  process.once('disconnect', leave)
  return () => { clearInterval(poll); process.off('disconnect', leave) }
}
