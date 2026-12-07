/** Native API keys stored by the Desktop profile's existing credentials provider. */
import type { Context } from '@deepseek-ai/cordis'
import type { NativeAgentProvider } from '@paperpanel/schemas/native-agents'
import { fields } from './codex-wire.ts'
import { NativeAgentFailure } from './failure.ts'
import type { NativeAgentKeys } from './auth.ts'

const REFERENCES = {
  codex: 'PAPERSTATION_NATIVE_CODEX_KEY',
  'claude-code': 'PAPERSTATION_NATIVE_CLAUDE_KEY',
  codebuddy: 'PAPERSTATION_NATIVE_CODEBUDDY_KEY',
} as const

type Provider = NonNullable<Context['credentials']>
type Reference = Parameters<Provider['describe']>[0]

function ref(provider: NativeAgentProvider): Reference {
  return REFERENCES[provider] as Reference
}

/**
 * Use the mounted local credential provider without accessing CLI-owned credentials.
 * @param context Reads the running Desktop profile's root context.
 * @returns Key operations that do not surface secret values to the renderer.
 */
export function nativeAgentKeys(context: () => Promise<Context>): NativeAgentKeys {
  async function provider(): Promise<Provider> {
    const current = (await context()).get('credentials')
    if (current === undefined) throw new NativeAgentFailure('UNSUPPORTED')
    return current
  }
  return {
    async configured(vendor) {
      const current = (await context()).get('credentials')
      return (await current?.describe(ref(vendor)))?.configured ?? false
    },
    async resolve(vendor) {
      const hit = await (await provider()).resolve(ref(vendor))
      if (hit === undefined || hit.value === '') return undefined
      if (vendor !== 'codebuddy') return { value: hit.value }
      try {
        const record = fields(JSON.parse(hit.value))
        if (typeof record.value !== 'string' || record.value === '') return undefined
        const { value, region } = record
        return { value, ...(region === 'global' || region === 'china' || region === 'ioa' ? { region } : {}) }
      } catch (_error) { return undefined }
    },
    async set(vendor, key) {
      await (await provider()).set(ref(vendor), vendor === 'codebuddy' ? JSON.stringify(key) : key.value)
    },
    async clear(vendor) {
      await (await provider()).unset(ref(vendor))
    },
  }
}
