/**
 * PaperStation native Agents (#UI-design:#29): the data this panel reads and the operations it calls are Otto's
 * shared types (`@paperpanel/schemas/native-agents`, plans/native-agents-design.md section 2); this file adds only
 * where the panel finds the Desktop bridge.
 */
import type { NativeAgentBridge } from '@paperpanel/schemas/native-agents'

export type * from '@paperpanel/schemas/native-agents'

/**
 * The bridge, when the Desktop app exposes it (`PAPERPANEL_NATIVE_AGENTS=1`); absent in Web and with the switch off.
 * @returns the bridge or undefined.
 */
export function nativeAgentsBridge(): NativeAgentBridge | undefined {
  const bridge = (globalThis as { paperpanelNativeAgents?: NativeAgentBridge }).paperpanelNativeAgents
  return typeof bridge?.request === 'function' ? bridge : undefined
}
