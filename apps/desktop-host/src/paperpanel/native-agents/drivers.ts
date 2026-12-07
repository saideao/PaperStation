/** Resolve installed Agent programs or a test copy's isolated fixtures. */
import { isAbsolute } from 'node:path'
import { findCliExecutable, setWindowsCliLauncher } from '@paperpanel/cli-runtime'
import type { NativeAgentAuthMode, NativeAgentProvider } from '@paperpanel/schemas/native-agents'
import { spawnWindowsCli } from '../runtime/windows-cli-launcher.ts'
import { createAcpDriver } from './acp.ts'
import type { NativeAgentKeys } from './auth.ts'
import { claudeAdapterLaunch } from './claude-launch.ts'
import { createNativeCodexDriver } from './codex.ts'
import { NativeAgentFailure } from './failure.ts'
import { fixtureLaunch, type NativeAgentLaunch } from './launch.ts'
import type { NativeAgentDriver } from './service.ts'

const conflictingEnvironment = {
  'claude-code': ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL'],
  codebuddy: ['CODEBUDDY_API_KEY', 'CODEBUDDY_AUTH_TOKEN', 'CODEBUDDY_BASE_URL', 'CODEBUDDY_INTERNET_ENVIRONMENT'],
  codex: ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'OPENAI_BASE_URL'],
}

/**
 * Create the drivers mounted by the opted-in Desktop Host.
 * @param env The Desktop startup environment.
 * @param keys The existing local credential provider, when available.
 * @returns Drivers keyed by native provider.
 */
export function createNativeAgentDrivers(
  env: NodeJS.ProcessEnv, keys?: NativeAgentKeys,
): Partial<Record<NativeAgentProvider, NativeAgentDriver>> {
  if (process.platform === 'win32') setWindowsCliLauncher(spawnWindowsCli)
  const fixture = process.env.PAPERPANEL_BUILD !== 'release' && env.PAPERPANEL_RELEASE !== '1'
    && env.PAPERPANEL_TEST_COPY === '1' && env.PAPERPANEL_NATIVE_AGENTS_FIXTURE_MODE === '1'
  const launch = (provider: NativeAgentProvider, discover: () => Promise<NativeAgentLaunch | undefined>) =>
    async (mode: NativeAgentAuthMode = 'native'): Promise<NativeAgentLaunch | undefined> => {
      const command = await discover()
      if (command === undefined || mode === 'native') return command
      const key = await keys?.resolve(provider)
      if (key === undefined) throw new NativeAgentFailure('AUTH_REQUIRED')
      const removeEnvironment = conflictingEnvironment[provider]
      if (provider === 'codex') {
        return {
          ...command, args: fixture ? command.args : ['-c', 'cli_auth_credentials_store="ephemeral"', ...command.args],
          removeEnvironment, apiKey: key.value,
        }
      }
      const environment = provider === 'claude-code' ? { ANTHROPIC_API_KEY: key.value } : {
        CODEBUDDY_API_KEY: key.value,
        ...(key.region === 'china' ? { CODEBUDDY_INTERNET_ENVIRONMENT: 'internal' }
          : key.region === 'ioa' ? { CODEBUDDY_INTERNET_ENVIRONMENT: 'ioa' } : {}),
      }
      return { ...command, environment: { ...command.environment, ...environment }, removeEnvironment, apiKey: key.value }
    }
  const drivers = {
    codex: createNativeCodexDriver(launch('codex', async () => {
      if (process.env.PAPERPANEL_BUILD !== 'release' && fixture) return fixtureLaunch(env.PAPERPANEL_NATIVE_AGENTS_CODEX_FIXTURE, env)
      const executable = await findCliExecutable('codex')
      return executable === undefined ? undefined : { executable, args: ['app-server', '--stdio'] }
    }), fixture),
    'claude-code': createAcpDriver('claude-code', launch('claude-code', async () => {
      if (process.env.PAPERPANEL_BUILD !== 'release' && fixture) {
        const adapter = fixtureLaunch(env.PAPERPANEL_NATIVE_AGENTS_CLAUDE_FIXTURE, env)
        const cli = env.PAPERPANEL_NATIVE_AGENTS_CLAUDE_EXECUTABLE_FIXTURE
        if (adapter === undefined || cli === undefined || !isAbsolute(cli)) return undefined
        return { ...adapter, environment: { CLAUDE_CODE_EXECUTABLE: cli, CLAUDE_AGENT_ACP_PROTOCOL: 'v1' } }
      }
      const executable = await findCliExecutable('claude')
      return executable === undefined ? undefined : claudeAdapterLaunch(executable)
    }), fixture),
    codebuddy: createAcpDriver('codebuddy', launch('codebuddy', async () => {
      if (process.env.PAPERPANEL_BUILD !== 'release' && fixture) return fixtureLaunch(env.PAPERPANEL_NATIVE_AGENTS_CODEBUDDY_FIXTURE, env)
      const executable = await findCliExecutable('codebuddy')
      return executable === undefined ? undefined : { executable, args: ['--acp'] }
    }), fixture),
  }
  if (process.env.PAPERPANEL_BUILD !== 'release' && fixture && env.PAPERPANEL_TEST_NATIVE_AGENTS_SIGNED_OUT === '1') {
    applySignedOutFixture(drivers)
  }
  return drivers
}

function applySignedOutFixture(drivers: Record<NativeAgentProvider, NativeAgentDriver>): void {
  for (const driver of Object.values(drivers)) {
    const status = driver.status.bind(driver)
    let signedIn = false
    driver.status = async (mode, retryVersion) => {
      const state = await status(mode, retryVersion)
      return mode === 'native' && !signedIn && state.state === 'ready' ? { ...state, state: 'authRequired' } : state
    }
    const begin = driver.beginLogin?.bind(driver)
    if (begin !== undefined) driver.beginLogin = async (method, signal) => {
      const login = await begin(method, signal)
      return { ...login, done: login.done.then((ready) => {
        if (ready && !signal.aborted) signedIn = true
        return ready
      }) }
    }
  }
}
