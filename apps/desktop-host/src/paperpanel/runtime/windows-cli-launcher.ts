import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { extname, isAbsolute } from 'node:path'

/** Run the target in a Job owned by the Node carrier.
 * @param executable Absolute native executable or Node entry point, or the name `node`.
 * @param args Literal arguments for the target.
 * @param cwd Target working directory.
 * @param env Filtered environment for the carrier and its target.
 * @returns Carrier with the target's standard streams and exit code.
 */
export function spawnWindowsCli(
  executable: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv,
): ChildProcessWithoutNullStreams {
  const script = /^(?:\.cjs|\.mjs|\.js)$/i.test(extname(executable))
  const node = executable.toLowerCase() === 'node' || executable.toLowerCase() === process.execPath.toLowerCase()
  const command = script || node ? process.execPath : executable
  if (!isAbsolute(command) || (script && !isAbsolute(executable)) || (!script && !node && !/\.(?:exe|com)$/i.test(command))) {
    throw new Error('Windows CLI requires an absolute program or Node entry point')
  }
  const bindings = import.meta.resolve('@deepseek-ai/dsh-win32-process')
  const runner = `
    import { setTimeout as pause } from 'node:timers/promises';
    import { closeHandleChecked, loadWin32ProcessBindings, pollProcessExit, spawnCurrentTokenJobProcess }
      from ${JSON.stringify(bindings)};
    const [runtime, command, ...args] = process.argv.slice(1);
    const disconnected = () => process.exit(1);
    process.once('disconnect', disconnected);
    if (runtime === 'native') delete process.env.ELECTRON_RUN_AS_NODE;
    const api = loadWin32ProcessBindings();
    try {
      const child = spawnCurrentTokenJobProcess(api, {
        command, applicationName: command, args, cwd: process.cwd(), env: process.env,
        stdio: { stdin: 0, stdout: 1, stderr: 2 },
      });
      try {
        let exit;
        while ((exit = pollProcessExit(api, child.process)) === undefined) await pause(10);
        process.exitCode = exit;
      } finally {
        try { closeHandleChecked(api, child.process, 'CLI process'); }
        finally { closeHandleChecked(api, child.job, 'CLI process Job'); }
      }
    } finally {
      process.off('disconnect', disconnected);
      if (process.connected) process.disconnect();
    }
  `
  const target = script ? [executable, ...args] : args
  const carrier = spawn(process.execPath, ['--expose-internals', '--input-type=module', '--eval', runner,
    '--', script || node ? 'node' : 'native', command, ...target], {
    cwd, env: { ...env, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) },
    shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
  })
  const { stdin, stdout, stderr } = carrier
  if (!stdin || !stdout || !stderr) {
    carrier.kill()
    throw new Error('Windows CLI carrier did not create its standard pipes')
  }
  return carrier as ChildProcessWithoutNullStreams
}
