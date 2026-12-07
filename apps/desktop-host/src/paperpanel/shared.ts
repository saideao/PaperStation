/**
 * PaperPanel: state the Host's main bundle and the assistant plugin bundle share. They are two files of the same
 * package loaded into one process, so each holds its own copy of these modules; one object kept on `globalThis`
 * under a registered symbol is what both see.
 */
import type { PaperServices } from '@paperpanel/core'

const KEY = Symbol.for('paperpanel.host.shared')

/** Publish the shared state (the Host's main bundle, once). */
export function publishShared(value: PaperServices): PaperServices {
  const holder = globalThis as unknown as Record<symbol, PaperServices | undefined>
  return holder[KEY] ??= value
}

/** The shared state, once the Host published it. */
export function sharedState(): PaperServices | undefined {
  return (globalThis as unknown as Record<symbol, PaperServices | undefined>)[KEY]
}
