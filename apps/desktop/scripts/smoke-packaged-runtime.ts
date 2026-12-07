/** Validate the assembled application, including native Office conversion outside ASAR. */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { desktopArtifactOutput, resolveDesktopBuildTarget, resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'
import { DESKTOP_HOST_PACKAGE, DESKTOP_HOST_RUNTIME_FILES } from '../src/core-package-set.ts'
import { readDesktopRuntime, verifyDesktopRuntime } from '../src/runtime-tree.ts'
import { verifyWindowsCode } from './windows-runtime-signature.mjs'
import { smokePreparedRuntime } from './smoke-prepared-runtime.ts'
import { resolveDesktopPackageTarget } from './package-target.ts'
import { PRODUCT } from './product.mjs'

const paths = resolveDesktopTargetBuildPaths()
const { values } = parseArgs({ options: { unsigned: { type: 'boolean', default: false }, 'skip-notarization': { type: 'boolean', default: false } }, allowPositionals: false })
const target = resolveDesktopBuildTarget()
const windows = target === 'win-x64'
const artifacts = desktopArtifactOutput(paths, { unsigned: values.unsigned, skipNotarization: values['skip-notarization'] }).directory
const application = windows ? join(artifacts, 'win-unpacked')
  : join(artifacts, target === 'mac-arm64' ? 'mac-arm64' : 'mac', `${PRODUCT.productName}.app`, 'Contents')
const resources = join(application, windows ? 'resources' : 'Resources')
const executable = windows ? join(application, `${PRODUCT.productName}.exe`) : join(application, 'MacOS', PRODUCT.productName)
// Check the artifact before starting the existing Office smoke. The runtime descriptor alone can validate an old
// cached package set, since it is generated from the same staged bytes.
const require = createRequire(import.meta.url)
const builderRequire = createRequire(require.resolve('app-builder-lib/package.json'))
const { extractFile } = builderRequire('@electron/asar') as { extractFile(archive: string, entry: string): Buffer }
const archive = join(resources, 'app.asar')
const hostEntries = [...DESKTOP_HOST_RUNTIME_FILES, 'lib/paperpanel/native-agent-supervisor.js']
  .map(file => ['../../desktop-host/' + file, 'dsh/node_modules/' + DESKTOP_HOST_PACKAGE + '/' + file] as const)
for (const [source, entry] of [
  ['../lib/main.js', 'lib/main.js'],
  ['../lib/preload-app.cjs', 'lib/preload-app.cjs'],
  ...hostEntries,
] as const) {
  const built = readFileSync(new URL(source, import.meta.url))
  // ASAR's linked dependency entries use the host path separator.
  if (!built.equals(extractFile(archive, join(...entry.split('/'))))) {
    throw new Error('desktop runtime: packaged file differs from this build: ' + entry)
  }
}
const descriptor = await verifyDesktopRuntime(paths.dsh, readDesktopRuntime(paths.dsh).release.version,
  resolveDesktopPackageTarget(target))
if (windows && !values.unsigned) await verifyWindowsCode(application)
await smokePreparedRuntime(join(resources, 'app.asar', 'dsh'), executable, join(resources, 'runtime'), descriptor)
