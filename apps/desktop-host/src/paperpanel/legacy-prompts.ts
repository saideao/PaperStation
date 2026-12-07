/**
 * PaperStation: our prompts are assembled on this machine (core prompt-refs.ts). Sessions written by an earlier version
 * of the app, which sent references to our model service, may still hold its placeholders and new chat's identity
 * marker; just before a request is sent this hook turns them into the text, so an old conversation can go on.
 * The nonce those placeholders carry was kept in the data folder; it is only read here, never made.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-llm-pi-ai'
import { expandLegacy, setLegacyNonce } from '@paperpanel/core'

const NONCE_FILE = 'paperstation-prompt-nonce'

/** Every string anywhere in a value, with an earlier version's leftovers expanded. */
export function expandAll(value: unknown): unknown {
  if (typeof value === 'string') return expandLegacy(value)
  if (Array.isArray(value)) return value.map(expandAll)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, expandAll(inner)]))
}

/**
 * Read an earlier version's nonce (if there is one) and install the request hook.
 * @param ctx - Host root context.
 */
export async function installLegacyPrompts(ctx: Context): Promise<void> {
  const home = process.env.DSH_HOME
  if (home !== undefined && home !== '') {
    setLegacyNonce(await readFile(join(home, NONCE_FILE), 'utf8').then(text => text.trim()).catch(() => undefined))
  }
  ctx.on('llm-pi-ai/request-payload', (_request, _payload, next) => {
    const body = next()
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return body
    return expandAll(body)
  })
}
