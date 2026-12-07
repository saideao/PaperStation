/**
 * PaperStation: the models every feature can use (review, cross review, import, magic revise, the assistant's review
 * card): the ones the user configured on dsh's 「模型」 settings page, exactly as the chat box lists them (every
 * registered provider route and its models). Whether a model reads images is its declared input types; whether it
 * calls tools is found out when a run starts (reviews.ts says so in one sentence when it does not).
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ModelCatalog, ReviewModels } from '@paperpanel/core'

interface ModelServices {
  readonly llm?: {
    listProviders(): readonly { id: string; name: string }[]
    listModels(provider: string): Promise<readonly { id: string; name: string; inputModalities?: readonly string[] }[]>
    resolveModelInfo?(provider: string, model: string): Promise<{
      inputModalities?: readonly string[]
      reasoning?: { efforts: readonly { id: string; name: string }[]; defaultEffort?: string }
    }>
  }
  readonly agentDefaultModel?: { currentSelection(): { provider: string; model: string } }
}

/**
 * The models now. A provider whose list cannot be read is left out (the settings page shows why).
 * @param ctx - Host root context.
 * @returns the default and the options.
 */
export async function reviewModels(ctx: Context): Promise<ReviewModels> {
  const services = ctx as unknown as ModelServices
  const llm = services.llm
  if (llm === undefined) return { options: [] }
  const groups = await Promise.all(llm.listProviders().map(async (provider) => {
    const models = await llm.listModels(provider.id).catch(() => [])
    return Promise.all(models.map(async (model) => {
      const reasoning = await llm.resolveModelInfo?.(provider.id, model.id).then(info => info.reasoning).catch(() => undefined)
      return {
        provider: provider.id, model: model.id, label: model.name, providerName: provider.name,
        images: model.inputModalities?.includes('image') === true,
        ...reasoning === undefined || reasoning.efforts.length === 0 ? {} : {
          efforts: reasoning.efforts.map(level => ({ id: level.id, name: level.name })),
          ...reasoning.defaultEffort === undefined ? {} : { defaultEffort: reasoning.defaultEffort },
        },
      }
    }))
  }))
  const options = groups.flat()
  let selected: { provider: string; model: string } | undefined
  try { selected = services.agentDefaultModel?.currentSelection() } catch { selected = undefined }
  const chosen = options.find(option => option.provider === selected?.provider && option.model === selected.model) ?? options[0]
  return { ...chosen === undefined ? {} : { default: { provider: chosen.provider, model: chosen.model } }, options }
}

/** Model information used inside PaperPanel flows, using the configured dsh routes. */
export function modelCatalog(ctx: Context): ModelCatalog {
  return {
    list: async () => {
      const { options, ...catalog } = await reviewModels(ctx)
      return { ...catalog, options: options.map(({ images, ...model }) => ({ ...model, readsImages: images })) }
    },
    info: async (provider, model) => {
      try {
        const info = await (ctx as unknown as ModelServices).llm?.resolveModelInfo?.(provider, model)
        const reasoning = info?.reasoning
        return { readsImages: info?.inputModalities?.includes('image') === true,
          ...(reasoning?.efforts.length ? { efforts: reasoning.efforts.map(({ id, name }) => ({ id, name })),
            ...(reasoning.defaultEffort === undefined ? {} : { defaultEffort: reasoning.defaultEffort }) } : {}) }
      } catch { return { readsImages: false } }
    },
  }
}
