/**
 * PaperStation test copies only: DeepSeek's (and OpenAI's) own API with a developer's key, for real runs the owner approved, through
 * the same route a user gets by adding a DeepSeek key on the 「模型」 page (`deepseek-official`, key reference
 * `DEEPSEEK_API_KEY`). Active only when the app runs as a test copy (PAPERPANEL_TEST_COPY=1) with
 * PAPERPANEL_DEV_DEEPSEEK_KEY_FILE naming an owner-only file. On Windows the operator sets the file ACL.
 * The key is read once into this module's
 * memory and answers that one credential reference: it is never written to the credentials file, the environment,
 * settings, logs or errors. A release build never sets PAPERPANEL_TEST_COPY, so this never runs there.
 */
import { readFile, stat } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'

/** The two methods of the credentials service this route answers for (dsh-credentials CredentialProvider). */
interface Credentials {
  resolve(ref: string): Promise<{ value: string; source: string } | undefined>
  describe(ref: string): Promise<{ configured: boolean; source?: string; writable: boolean; masked?: string }>
}

/** The credential reference DeepSeek's API-key route resolves. */
export const DEV_KEY_REF = 'DEEPSEEK_API_KEY'

/**
 * The developer keys a test copy may use, each answering one credential reference: DeepSeek's own API (the
 * deepseek-official route) and OpenAI's (the built-in OpenAI provider on the 「模型」 page, `apiKeyEnv: OPENAI_API_KEY`).
 */
const DEV_KEYS: readonly { readonly fileEnv: string; readonly ref: string }[] = [
  { fileEnv: 'PAPERPANEL_DEV_DEEPSEEK_KEY_FILE', ref: DEV_KEY_REF },
  { fileEnv: 'PAPERPANEL_DEV_OPENAI_KEY_FILE', ref: 'OPENAI_API_KEY' },
]

let active = false

/** Whether a developer route is on. */
export const devDeepSeekActive = (): boolean => active

/** One owner-only key file's key, or undefined. */
async function keyFrom(ctx: Context, file: string | undefined): Promise<string | undefined> {
  if (file === undefined || file === '') return undefined
  const info = await stat(file).catch(() => undefined)
  // Node's POSIX mode bits do not describe Windows access. The test-copy operator controls the file's ACL.
  if (!info?.isFile() || (process.platform !== 'win32' && (info.mode & 0o077) !== 0)) {
    ctx.logger.warn('paperpanel dev route: a key file is missing or readable by others; not used')
    return undefined
  }
  const key = (await readFile(file, 'utf8')).trim()
  return key === '' ? undefined : key
}

/**
 * Turn the developer routes on when a test copy asks for them.
 * @param ctx - Host root context.
 */
export async function installDevDeepSeek(ctx: Context): Promise<void> {
  if (process.env.PAPERPANEL_RELEASE === '1' || process.env.PAPERPANEL_TEST_COPY !== '1') return
  const keys = new Map<string, string>()
  for (const { fileEnv, ref } of DEV_KEYS) {
    const key = await keyFrom(ctx, process.env[fileEnv])
    if (key !== undefined) keys.set(ref, key)
  }
  if (keys.size === 0) return
  active = true
  ctx.inject(['credentials'], (child) => {
    const credentials = (child as unknown as { credentials: Credentials }).credentials
    const resolve = credentials.resolve.bind(credentials)
    const describe = credentials.describe.bind(credentials)
    credentials.resolve = (ref) => {
      const key = keys.get(ref)
      return key === undefined ? resolve(ref) : Promise.resolve({ value: key, source: 'dev' })
    }
    // Configured, from this route, not editable; no masked preview of the key.
    credentials.describe = ref => keys.has(ref) ? Promise.resolve({ configured: true, source: 'dev', writable: false }) : describe(ref)
    child.effect(() => () => { credentials.resolve = resolve; credentials.describe = describe })
  })
  ctx.logger.info(`paperpanel dev route: on (test copy, ${[...keys.keys()].join(', ')})`)
}
