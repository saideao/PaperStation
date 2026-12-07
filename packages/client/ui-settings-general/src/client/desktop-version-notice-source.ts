import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { DesktopVersionNotice, DesktopVersionNoticeBridge } from '../types.ts'

/** Observe the main process without losing a notification that races the initial read.
 * @param bridge - The isolated preload available in a PaperStation release window.
 * @returns The observable notice and its teardown.
 */
export function observeDesktopVersionNotice(bridge: DesktopVersionNoticeBridge) {
  const notice = createSnapshotStore<DesktopVersionNotice | undefined>(undefined)
  let active = true
  let received = false
  const unsubscribe = bridge.subscribe((next) => {
    received = true
    notice.set(next)
  })
  void bridge.status().then((next) => {
    if (active && !received) notice.set(next)
  }, () => undefined)
  return {
    notice,
    dispose() {
      active = false
      unsubscribe()
    },
  }
}
