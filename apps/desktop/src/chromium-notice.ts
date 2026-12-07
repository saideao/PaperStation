/** Locate the original Chromium license in the installed Desktop package. */
import { join } from 'node:path'

/** Name of the original Chromium HTML notice in the Electron distribution. */
export const CHROMIUM_NOTICE = 'LICENSES.chromium.html'

/**
 * Locate the original Chromium license beside the Windows executable or in Resources on macOS.
 * @param resources - Absolute package Resources directory.
 * @param platform - Target platform of the package.
 * @returns The platform's single Chromium HTML notice path.
 */
export function chromiumNoticePath(resources: string, platform: NodeJS.Platform): string {
  return platform === 'win32' ? join(resources, '..', CHROMIUM_NOTICE) : join(resources, CHROMIUM_NOTICE)
}
