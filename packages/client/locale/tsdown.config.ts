import { readConfiguredProductName } from '../../../scripts/paperpanel/product-name.ts'
import { clientBundle } from '../tsdown.client.ts'

const bundle = clientBundle(import.meta.dirname, ['lib/types/index.js'])

export default (options: Parameters<typeof bundle>[0]) => bundle(options).map(config =>
  config.name?.endsWith('/client') === true ? {
    ...config,
    define: { ...config.define, __DSH_PRODUCT_NAME__: JSON.stringify(readConfiguredProductName()) },
  } : config,
)
