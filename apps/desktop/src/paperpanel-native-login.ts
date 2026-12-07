/** Browser and Terminal launches requested by the native Agent Host for the owning window. */
import { execFile } from 'node:child_process'
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import { shell } from 'electron'

const runFile = promisify(execFile)

function quote(value: string): string {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'"
}

/**
 * Open the verified provider's browser or terminal target. The renderer sees only the login ID.
 * Windows Terminal receives the verified executable as a literal path, including any semicolons.
 * @param value The private launch description from the Desktop Host.
 * @param openWindowsConsole Starts the Host's fixed Claude fallback console command.
 */
export async function openNativeLogin(
  value: unknown, openWindowsConsole: () => Promise<void>,
): Promise<void> {
  if (typeof value !== 'object' || value === null || !('kind' in value)) throw new Error('Invalid native login target')
  if (value.kind === 'browser') {
    if (!('url' in value) || typeof value.url !== 'string') throw new Error('Invalid native login URL')
    const url = new URL(value.url)
    if (url.origin !== 'https://auth.openai.com' || url.username || url.password || url.pathname !== '/oauth/authorize') {
      throw new Error('Unexpected native login URL')
    }
    await shell.openExternal(url.href)
    return
  }
  if (value.kind !== 'terminal' || !('executable' in value) || typeof value.executable !== 'string' || !isAbsolute(value.executable)) {
    throw new Error('Invalid native terminal command')
  }
  const executable = value.executable
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA
    const wt = local === undefined ? undefined : join(local, 'Microsoft', 'WindowsApps', 'wt.exe')
    if (wt !== undefined && await access(wt).then(() => true, () => false)) {
      // Windows Terminal splits commands at unescaped semicolons even within one argv entry.
      const terminalPath = executable.replaceAll(';', '\\;')
      await runFile(wt, ['new-tab', terminalPath, 'auth', 'login'], { windowsHide: true, timeout: 5_000 })
    } else await openWindowsConsole()
    return
  }
  if (process.platform !== 'darwin') throw new Error('Native terminal login is unavailable on this platform')
  const directory = await mkdtemp(join(tmpdir(), 'paperstation-native-login-'))
  const script = join(directory, 'Claude Code Login.command')
  const clean = (): Promise<void> => rm(directory, { recursive: true, force: true })
  try {
    const cleanup = quote('rm -f -- ' + quote(script) + '\nrmdir -- ' + quote(directory))
    await writeFile(script, '#!/bin/sh\ntrap ' + cleanup + ' EXIT\n' + quote(executable) + ' auth login\n', { flag: 'wx', mode: 0o700 })
    await runFile('/usr/bin/open', ['-a', 'Terminal', script], { timeout: 5_000 })
    setTimeout(() => { void clean().catch(() => undefined) }, 5 * 60_000).unref()
  } catch (error) {
    await clean()
    throw error
  }
}
