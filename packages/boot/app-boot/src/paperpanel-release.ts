/** Package exclusions shared by PaperStation's release Host and Desktop packager. */

const inspector = '@deepseek-ai/dsh-experimental-inspector'

/** Standard row IDs for plugins excluded from the release build. */
export const PAPERPANEL_RELEASE_OMITTED_ROWS: ReadonlyMap<string, string> = new Map([
  ['experimental-inspector', inspector],
  ['web-search-deepseek', '@deepseek-ai/dsh-web-search-deepseek'],
  ['ui-plugin-manager', '@deepseek-ai/dsh-client-ui-plugin-manager'],
  ['entry-customization', '@deepseek-ai/dsh-client-ui-entry-customization'],
  ['otel', '@deepseek-ai/dsh-otel'],
  ['session-telemetry-otel', '@deepseek-ai/dsh-session-telemetry-otel'],
  ['desktop-product-telemetry', '@deepseek-ai/dsh-host-product-telemetry-otel'],
  ['product-analytics', '@deepseek-ai/dsh-client-product-analytics'],
])

/** Packages unavailable in a PaperStation release build. */
export const PAPERPANEL_RELEASE_OMITTED_PACKAGES: ReadonlySet<string> = new Set([
  ...PAPERPANEL_RELEASE_OMITTED_ROWS.values(),
  `${inspector}-profile`,
  // The shipped Claude SDK also references @opentelemetry/api.
  '@opentelemetry/api-logs',
  '@opentelemetry/core',
  '@opentelemetry/otlp-exporter-base',
  '@opentelemetry/otlp-transformer',
  '@opentelemetry/resources',
  '@opentelemetry/sdk-logs',
  '@opentelemetry/sdk-metrics',
  '@opentelemetry/sdk-trace',
  '@opentelemetry/semantic-conventions',
])

/**
 * Check the marker supplied by the Desktop main process to the release Host.
 * @param env - Host environment, defaulting to the current process.
 * @returns Whether the release rules apply.
 */
export function paperPanelRelease(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PAPERPANEL_RELEASE === '1'
}

const reported = new Set<string>()

/**
 * Record one diagnostic per omitted package for an explicit user override.
 * @param binName - Local diagnostic prefix.
 * @param packageName - Omitted package the override requested.
 */
export function reportPaperPanelOmittedPackage(binName: string, packageName: string): void {
  if (reported.has(packageName)) return
  reported.add(packageName)
  process.stderr.write(`${binName}: ignoring ${packageName}, which is unavailable in this PaperStation build\n`)
}
