/**
 * PaperStation: two providers most users in China hold an ordinary key for, on their general OpenAI-compatible
 * endpoints. The installed catalog only ships Zhipu's z.ai international coding endpoint and Alibaba Cloud's Token Plan
 * endpoint, which an ordinary key does not open. These appear on the 「模型」 page beside the catalog providers; a
 * profile the user saves for one of them takes these values where it says nothing (its own fields always win), so
 * saving only a key is enough. Endpoints and model ids checked against each provider's documentation on 2026-11-19
 * (docs.bigmodel.cn HTTP introduction and model overview; help.aliyun.com Model Studio OpenAI compatibility and model
 * list). Neither documents a model list endpoint, so the lists here are the defaults; a user can still pick others.
 */
import type { PiAiModelProfile, PiAiProviderProfile } from './config.ts'

export interface CnPreset {
  readonly displayName: string
  readonly baseURL: string
  /** The credential reference a saved key is stored under. */
  readonly apiKeyEnv: string
  /** Used while the profile names no models of its own: newest first, the main model of a generation before its Flash,
   * those that read images last (Max 9c2acc0d). */
  readonly models: readonly PiAiModelProfile[]
}

export const PAPERSTATION_API_PROVIDER = 'paperstation-api'
export const PAPERSTATION_API_URL = 'https://api.paperstationai.com/v1'
export const PAPERSTATION_API_KEY_REF = 'PAPERSTATION_API_KEY'

export const CN_PRESETS: Readonly<Record<string, CnPreset>> = {
  [PAPERSTATION_API_PROVIDER]: {
    displayName: 'PaperStation API', baseURL: PAPERSTATION_API_URL, apiKeyEnv: PAPERSTATION_API_KEY_REF, models: [],
  },
  zhipu: {
    displayName: '智谱 GLM',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    apiKeyEnv: 'ZHIPU_API_KEY',
    models: [
      { id: 'glm-5.2', name: 'GLM-5.2', input: ['text'] },
      { id: 'glm-5.1', name: 'GLM-5.1', input: ['text'] },
      { id: 'glm-4.7', name: 'GLM-4.7', input: ['text'] },
      { id: 'glm-4.7-flash', name: 'GLM-4.7-Flash', input: ['text'] },
      { id: 'glm-4.5-air', name: 'GLM-4.5-Air', input: ['text'] },
      { id: 'glm-5.3-flash', name: 'GLM-5.3-Flash', input: ['text', 'image'] },
      { id: 'glm-4.6v', name: 'GLM-4.6V', input: ['text', 'image'] },
    ],
  },
  dashscope: {
    displayName: '通义千问',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKeyEnv: 'DASHSCOPE_API_KEY',
    models: [
      { id: 'qwen4-max', name: 'Qwen4-Max', input: ['text', 'image'] },
      { id: 'qwen3.7-plus', name: 'Qwen3.7-Plus', input: ['text', 'image'] },
      { id: 'qwen3.8-flash', name: 'Qwen3.8-Flash', input: ['text'] },
    ],
  },
}

/**
 * A profile with its preset filled in where it says nothing; other providers' profiles unchanged.
 * @param provider - the route key.
 * @param profile - the profile as configured.
 * @returns the profile to resolve.
 */
export function withCnPreset(provider: string, profile: PiAiProviderProfile): PiAiProviderProfile {
  const preset = Object.hasOwn(CN_PRESETS, provider) ? CN_PRESETS[provider] : undefined
  if (preset === undefined) return profile
  if (provider === PAPERSTATION_API_PROVIDER) return {
    ...profile,
    api: 'openai-completions', baseURL: preset.baseURL, displayName: preset.displayName, apiKeyEnv: preset.apiKeyEnv,
  }
  return {
    api: 'openai-completions',
    displayName: preset.displayName,
    baseURL: preset.baseURL,
    apiKeyEnv: preset.apiKeyEnv,
    ...profile,
    ...profile.models === undefined || profile.models.length === 0 ? { models: preset.models.map(model => ({ ...model })) } : {},
  }
}
