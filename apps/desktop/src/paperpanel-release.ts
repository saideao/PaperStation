/**
 * PaperStation: the release build (byok-lockdown.md). Packaging defaults to release; the cloned-source launcher selects development. The bundler writes `process.env.PAPERPANEL_BUILD` into this file as a literal, so nothing set at run time
 * changes it. A release build honours none of the test and developer switches: it removes them from its own
 * environment before any other module reads them, refuses to start with a debugging switch, and tells the Host it is a
 * release build (`PAPERPANEL_RELEASE=1`), which then adds the bundles' release layer (hidden surfaces) and leaves the
 * developer route and test hooks off. Since the community edition (11-19) the user's own settings layer,
 * `.credentials.yaml` and `.env` are read as in dsh. A test build (kept on our own Macs, never handed out) behaves as before.
 * Imported first by main.ts: its body runs before any other module of the main process.
 */
import { app } from 'electron'

/** Whether this is a release build; written in at bundle time (tsdown.config.ts), false when run unbundled (tests). */
export const RELEASE_BUILD: boolean = process.env.PAPERPANEL_BUILD === 'release'

/** Whether this package was bundled as a test build. */
export const TEST_BUILD: boolean = process.env.PAPERPANEL_BUILD === 'test'

/** Whether the local source launcher built this bundle. */
export const SOURCE_DEVELOPMENT_BUILD: boolean = process.env.PAPERPANEL_BUILD === 'development'

/** The packaged test copy can exercise release-only shell restrictions without launching a release build. */
export const RELEASE_SURFACES: boolean = RELEASE_BUILD
  || (TEST_BUILD && process.env.PAPERPANEL_TEST_RELEASE_SURFACES === '1')

/** The environment variable the main process sets for the Host of a release build (and removes otherwise). */
export const RELEASE_HOST_VARIABLE = 'PAPERPANEL_RELEASE'

/** In a test build only: run the Host as a release build's (release layer, no user layers, `.env` or credentials file). */
export const TEST_RELEASE_HOST_VARIABLE = 'PAPERPANEL_TEST_RELEASE_HOST'

/** Prefixes of the variables a release build does not take from its launcher: ours and the harness's own switches. */
const RELEASE_REMOVED_PREFIXES = ['PAPERPANEL_', 'DSH_'] as const

/** Single variables a release build does not take from its launcher: Node's module and option injection. */
const RELEASE_REMOVED_NAMES = new Set(['NODE_OPTIONS', 'NODE_PATH'])

/**
 * Whether a release build ignores this inherited environment variable.
 * @param name - the variable's name.
 * @returns true for every `PAPERPANEL_*` and `DSH_*` name and Node's injection variables.
 */
export function releaseRemoves(name: string): boolean {
  return RELEASE_REMOVED_NAMES.has(name) || RELEASE_REMOVED_PREFIXES.some(prefix => name.startsWith(prefix))
}

/**
 * Remove what a release build ignores from an environment, in place.
 * @param env - the environment (the main process's own at startup).
 * @returns the names removed, for the log.
 */
export function removeReleaseIgnored(env: NodeJS.ProcessEnv): string[] {
  const removed = Object.keys(env).filter(releaseRemoves)
  for (const name of removed) Reflect.deleteProperty(env, name)
  return removed
}

/** Command-line switches that open the app to a debugger; a release build does not start with any of them. */
export const RELEASE_REFUSED_SWITCHES = [
  'remote-debugging-port', 'remote-debugging-pipe', 'remote-debugging-address', 'remote-allow-origins',
  'inspect', 'inspect-brk', 'inspect-port', 'inspect-publish-uid', 'js-flags',
] as const

/**
 * The debugging switches present on a command line.
 * @param hasSwitch - whether the command line carries a switch (Electron's `app.commandLine.hasSwitch`).
 * @param argv - the raw arguments, for the `--inspect*` forms Chromium does not parse as switches.
 * @returns the refused switches found, empty when none.
 */
export function refusedSwitches(hasSwitch: (name: string) => boolean, argv: readonly string[]): string[] {
  return RELEASE_REFUSED_SWITCHES.filter(name => hasSwitch(name)
    || argv.some(arg => arg === `--${name}` || arg.startsWith(`--${name}=`)))
}

/**
 * Apply the release rules to this process: refuse debugging switches, drop the ignored variables, mark the Host's
 * environment. A test build clears the Host marker, so an inherited one means nothing, unless
 * the test launcher explicitly asks for a release Host.
 * @param release - whether this is a release build.
 * @param env - the process environment.
 * @param commandLine - Electron's command line and the raw arguments.
 * @param exit - ends the process (a release build started with a debugging switch).
 */
export function applyReleaseRules(
  release: boolean,
  env: NodeJS.ProcessEnv,
  commandLine: {
    readonly hasSwitch: (name: string) => boolean
    readonly removeSwitch: (name: string) => void
    readonly argv: readonly string[]
  },
  exit: (code: number) => void,
): void {
  if (!release) {
    // A test copy can run its Host as a release build's, to check the release configuration on our own Macs.
    if (process.env.PAPERPANEL_BUILD !== 'release' && env[TEST_RELEASE_HOST_VARIABLE] === '1') env[RELEASE_HOST_VARIABLE] = '1'
    else Reflect.deleteProperty(env, RELEASE_HOST_VARIABLE)
    return
  }
  const refused = refusedSwitches(commandLine.hasSwitch, commandLine.argv)
  if (refused.length > 0) {
    for (const name of refused) commandLine.removeSwitch(name)
    console.error(`PaperStation: this build does not start with ${refused.map(name => `--${name}`).join(', ')}`)
    exit(1)
    return
  }
  const removed = removeReleaseIgnored(env)
  if (removed.length > 0) console.warn(`PaperStation: ignored launch variables ${removed.join(', ')}`)
  env[RELEASE_HOST_VARIABLE] = '1'
}

applyReleaseRules(RELEASE_BUILD, process.env, {
  hasSwitch: name => app.commandLine.hasSwitch(name),
  removeSwitch: (name) => { app.commandLine.removeSwitch(name) },
  argv: process.argv,
}, (code) => { process.exit(code) })
