/** POSIX group leader for a native agent. Only the Host can keep its IPC channel open. */
import { execFileSync, spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'

const args = process.argv.slice(2)
const lease = args[0] === '--paper-turn-lease' ? args.splice(0, 2)[1] : undefined
const executable = args.shift()
const group = String(process.pid)
// The Claude SDK uses a bare Node command for JavaScript entrypoints. The Host's PATH also supplies that command.
if (!process.connected || executable === undefined
  || (!isAbsolute(executable) && !/^[a-zA-Z0-9_.+-]+$/u.test(executable))) process.exit(1)

const actual = execFileSync('/bin/ps', ['-p', group, '-o', 'pgid='],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 300 }).trim()
if (actual !== group || process.pid <= 1) process.exit(1)
if (lease !== undefined) {
  if (!isAbsolute(lease)) process.exit(1)
  writeFileSync(lease, group, { flag: 'wx', mode: 0o600 })
}

let closing = false
function closeGroup(): void {
  if (closing) return
  closing = true
  process.kill(-process.pid, 'SIGTERM')
  setTimeout(() => { process.kill(-process.pid, 'SIGKILL') }, 500)
}

process.on('SIGTERM', closeGroup)
process.on('disconnect', closeGroup)

const env = { ...process.env }
if (executable !== process.execPath) delete env.ELECTRON_RUN_AS_NODE
const agent = spawn(executable, args, { env, stdio: 'inherit', shell: false })
agent.once('error', closeGroup)
agent.once('exit', closeGroup)
