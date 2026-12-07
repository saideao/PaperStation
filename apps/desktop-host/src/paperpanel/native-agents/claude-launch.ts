/** Resolve the pinned Claude ACP adapter while requiring the user's installed Claude Code. */
import { stat } from 'node:fs/promises'
import { dirname, extname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NativeAgentFailure } from './failure.ts'
import type { NativeAgentLaunch } from './launch.ts'

/**
 * Pair an absolute user CLI executable with the pinned adapter's shipped entry.
 * @param executable The discovered user-installed Claude Code.
 * @returns A Node carrier command and the adapter's native CLI override.
 */
export async function claudeAdapterLaunch(executable: string): Promise<NativeAgentLaunch> {
  if (!isAbsolute(executable) || (process.platform === 'win32' && !/^\.(?:exe|com)$/iu.test(extname(executable)))) {
    throw new NativeAgentFailure('INCOMPATIBLE')
  }
  const manifest = fileURLToPath(import.meta.resolve('@agentclientprotocol/claude-agent-acp/package.json'))
  const entry = join(dirname(manifest), 'dist', 'index.js')
  const [adapter, cli] = await Promise.all([stat(entry), stat(executable)])
  if (!adapter.isFile() || !cli.isFile()) throw new NativeAgentFailure('NOT_INSTALLED')
  return {
    executable: process.execPath,
    args: [entry],
    environment: { CLAUDE_CODE_EXECUTABLE: executable, CLAUDE_AGENT_ACP_PROTOCOL: 'v1' },
  }
}
