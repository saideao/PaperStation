/**
 * PaperPanel preview: developer mode. Off unless the data directory's `paperpanel.config.json` says
 * `{ "devMode": true }`; there is no switch in the interface. When on, the app window shows developer-only
 * surfaces (the DeepSeek key kept for testing in Settings, the composer's speed and cache statistics).
 * A release build ({@link RELEASE_BUILD}) ignores the file.
 */
import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RELEASE_SURFACES } from './paperpanel-release.ts'

/** Whether this build honours `devMode` at all; false in a release build. */
export const DEV_MODE_ALLOWED: boolean = !RELEASE_SURFACES

/** The renderer argument that marks the app window as developer mode. */
export const DEV_MODE_ARGUMENT = '--pp-dev-mode'

/** The data directory's `paperpanel.config.json`, when this build honours it and it holds an object. */
export function paperPanelDevConfig(): Record<string, unknown> | undefined {
  if (!DEV_MODE_ALLOWED) return undefined
  try {
    const config: unknown = JSON.parse(readFileSync(join(app.getPath('userData'), 'paperpanel.config.json'), 'utf8'))
    return typeof config === 'object' && config !== null && !Array.isArray(config) ? config as Record<string, unknown> : undefined
  } catch {
    return undefined
  }
}

/**
 * Read developer mode from `<userData>/paperpanel.config.json`.
 * @returns true only when allowed and the file sets `devMode: true`.
 */
export function paperPanelDevMode(): boolean {
  return paperPanelDevConfig()?.devMode === true
}
