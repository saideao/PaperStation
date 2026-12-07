/** Materialize the complete production runtime before publishing Desktop resources. */

import { resolveMacOSSignatureCacheDirectory } from './macos-signature-cache-directory.mjs'
import { recordPackagingEvent } from './packaging-run.mjs'
import { packagingStep } from './packaging-step.mjs'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, relative, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { desktopNodeEnvironment } from '../src/node-environment.ts'
import { createRuntimeProjectMetadata } from '../src/project-manager.ts'
import { DESKTOP_HOST_PROTOCOL_VERSION } from '../src/host-protocol.ts'
import { parseDesktopRelease, type DesktopRelease } from '../src/release.ts'
import {
  DESKTOP_HOST_PACKAGE,
  DESKTOP_HOST_RUNTIME_FILES,
  DESKTOP_PACKAGES_DIR,
  DESKTOP_PACKAGE_SET_FILE,
  readDesktopCorePackageSet,
  verifyDesktopCoreLockfile,
} from '../src/core-package-set.ts'
import { smokePrimaryRuntime } from './prepare-primary-runtime.ts'
import { smokePreparedRuntime } from './smoke-prepared-runtime.ts'
import { prepareRuntimeManifests } from './prepare-runtime-manifests.ts'
import { prepareRuntimePatches, verifyRuntimePatches } from './prepare-runtime-patches.ts'
import { recordRuntimeLockRefresh, stagePinnedRuntimeLock, verifyGeneratedRuntimeLock } from './runtime-lock.ts'
import { writeDesktopRuntime, writeDesktopRuntimeAsync, verifyDesktopRuntime } from '../src/runtime-tree.ts'
import {
  resolveDesktopAppId,
  resolveMacOSSigningEnvironment,
  resolveNpmRegistry,
} from './desktop-release-environment.mjs'
import {
  signMacOSRuntime,
} from './macos-runtime.ts'
import { desktopTargetPlatform, resolveDesktopBuildTarget, resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'
import { desktopRuntimeFileExclusion } from './runtime-file-policy.ts'
import { runtimeSourceOmissions } from './runtime-source-policy.ts'
import { PAPERPANEL_RELEASE_OMITTED_PACKAGES } from '../../../packages/boot/app-boot/src/paperpanel-release.ts'
import { selectOfficeEngine } from '../../../scripts/libreoffice-packages.mjs'

const APP_ROOT = resolve(import.meta.dirname, '..')
const BUILD_PATHS = resolveDesktopTargetBuildPaths()
const DSH_OUTPUT_ROOT = BUILD_PATHS.dsh
const BUILD_ROOT = mkdtempSync(join(tmpdir(), 'dsh-desktop-runtime-'))
const STORE_ROOT = BUILD_PATHS.pnpmStore
const RUNTIME_ROOT = BUILD_PATHS.runtime
const PNPM_BUILD_STATE = BUILD_PATHS.dshPnpm
const PACKAGE_SET_ROOT = BUILD_PATHS.packageSet
const NODE = join(BUILD_PATHS.electron, process.platform === 'win32' ? 'electron.exe' : 'Electron.app/Contents/MacOS/Electron')
const PNPM = join(RUNTIME_ROOT, 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs')

function manifestVersion(path: string, subject: string): string {
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown }
  if (typeof manifest.version !== 'string') throw new Error(`desktop runtime: ${subject} has no version`)
  return manifest.version
}

function desktopRelease(): DesktopRelease {
  const version = manifestVersion(join(APP_ROOT, 'package.json'), 'desktop package')
  const dshVersion = manifestVersion(resolve(APP_ROOT, '..', '..', 'package.json'), 'root dsh package')
  if (version !== dshVersion) {
    throw new Error(`desktop runtime: Electron ${version} must bind the same version of @deepseek-ai/dsh, found ${dshVersion}`)
  }
  const runtime = JSON.parse(readFileSync(join(RUNTIME_ROOT, 'versions.json'), 'utf8')) as Record<string, unknown>
  return parseDesktopRelease({
    schemaVersion: 1,
    version,
    hostProtocolVersion: DESKTOP_HOST_PROTOCOL_VERSION,
    nodeVersion: runtime.node,
    pnpmVersion: runtime.pnpm,
  })
}

function runPnpm(args: readonly string[]): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const [command, ...commandArgs] = args
    if (command === undefined) throw new Error('desktop runtime: pnpm command is required')
    const registry = resolveNpmRegistry(process.env)
    const offline = process.env.npm_config_offline === 'true'
    const config = join(PNPM_BUILD_STATE, 'config')
    const userConfig = join(config, 'npmrc')
    mkdirSync(config, { recursive: true })
    writeFileSync(userConfig, '')
    const child = spawn(NODE, [
      '--expose-internals',
      PNPM,
      `--config.registry=${registry}`,
      `--config.store-dir=${STORE_ROOT}`,
      '--config.verify-store-integrity=true',
      '--config.update-notifier=false',
      '--config.package-import-method=copy',
      '--config.enable-global-virtual-store=false',
      `--config.userconfig=${userConfig}`,
      `--config.globalconfig=${userConfig}`,
      command,
      ...commandArgs,
      ...(offline ? ['--offline', '--reporter=ndjson'] : []),
    ], {
      cwd: BUILD_ROOT,
      env: {
        ...Object.fromEntries(Object.entries(process.env).filter(([name]) => (
          name !== 'NODE_OPTIONS' && name !== 'NODE_PATH' && !/^DSH_DESKTOP_/u.test(name) && !/^(?:npm|pnpm|corepack)_/iu.test(name)
        ))),
        NPM_CONFIG_REGISTRY: registry,
        NPM_CONFIG_STORE_DIR: STORE_ROOT,
        NPM_CONFIG_USERCONFIG: userConfig,
        ...desktopNodeEnvironment(NODE, join(RUNTIME_ROOT, 'bin'), {}),
        PATH: `${join(RUNTIME_ROOT, 'bin')}${delimiter}${process.env.PATH ?? ''}`,
        // Offline resolution uses the build machine's existing pnpm metadata cache.
        ...(offline ? {} : { XDG_CACHE_HOME: join(PNPM_BUILD_STATE, 'cache') }),
        XDG_CONFIG_HOME: config,
        XDG_STATE_HOME: join(PNPM_BUILD_STATE, 'state'),
      },
      stdio: ['inherit', offline ? 'pipe' : 'inherit', 'inherit'],
    })
    const missing = new Set<string>()
    if (child.stdout !== null) {
      // The default reporter can omit nested optional dependencies that it dropped.
      createInterface({ input: child.stdout }).on('line', (line) => {
        if (!line.startsWith('{')) { console.log(line); return }
        let event: {
          name: string
          level?: string
          reason?: string
          message?: string
          err?: { message?: string }
          package?: { name?: string; id?: string; bareSpecifier?: string; version?: string }
        }
        try { event = JSON.parse(line) as typeof event }
        catch (error) {
          console.log(line)
          return
        }
        if (event.name === 'pnpm:skipped-optional-dependency'
          && (event.reason === 'resolution_failure' || event.reason === 'fetch_failure')) {
          const pkg = event.package
          missing.add(pkg?.name === undefined
            ? pkg?.id ?? pkg?.bareSpecifier ?? '(name unavailable)'
            : `${pkg.name}@${pkg.bareSpecifier ?? pkg.version ?? '?'}`)
        }
        if (event.level === 'warn' || event.level === 'error') console.log(event.message ?? event.err?.message ?? line)
      })
    }
    child.once('error', reject)
    child.once('close', (code, signal) => {
      if (missing.size > 0) {
        reject(new Error(`desktop runtime: missing offline pnpm dependencies: ${[...missing].sort().join(', ')}`))
      } else if (code === 0) resolvePromise()
      else reject(new Error(`desktop runtime: ${offline ? 'offline ' : ''}pnpm ${command} exited with ${String(code ?? signal)}`))
    })
  })
}

async function main(): Promise<void> {
  const refreshRuntimeLock = process.argv.includes('--refresh-runtime-lock')
  try {
    const targetName = resolveDesktopBuildTarget()
    const pinnedLock = targetName === 'mac-arm64'
    const windows = targetName === 'win-x64'
    const recordDirectory = process.env.DSH_DESKTOP_PACKAGING_RUN_DIR
    if (refreshRuntimeLock && (!pinnedLock || recordDirectory === undefined || process.env.npm_config_offline !== 'true')) {
      throw new Error('desktop runtime: refresh requires the offline mac-arm64 packaging command and its record directory')
    }
    const pinnedDirectory = join(import.meta.dirname, 'runtime-locks', targetName)
    console.log(`desktop runtime: pnpm store ${STORE_ROOT}`)
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:reset', async () => {
      if (!refreshRuntimeLock) rmSync(DSH_OUTPUT_ROOT, { recursive: true, force: true })
      rmSync(PNPM_BUILD_STATE, { recursive: true, force: true })
      mkdirSync(STORE_ROOT, { recursive: true })
    })
    const release = desktopRelease()
    const patches = await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:stage-packages', async () => {
      copyFileSync(join(PACKAGE_SET_ROOT, DESKTOP_PACKAGE_SET_FILE), join(BUILD_ROOT, DESKTOP_PACKAGE_SET_FILE))
      cpSync(join(PACKAGE_SET_ROOT, DESKTOP_PACKAGES_DIR), join(BUILD_ROOT, DESKTOP_PACKAGES_DIR), { recursive: true })
      createRuntimeProjectMetadata(BUILD_ROOT, release)
      return prepareRuntimePatches(BUILD_ROOT, resolve(APP_ROOT, '..', '..'))
    })
    const packageSet = readDesktopCorePackageSet(BUILD_ROOT, release.version)
    await packagingStep(recordDirectory, 'runtime:lockfile', async () => {
      if (pinnedLock && !refreshRuntimeLock) {
        stagePinnedRuntimeLock(pinnedDirectory, BUILD_ROOT, packageSet)
      } else {
        if (!pinnedLock) console.log(`desktop runtime: ${targetName} uses an unpinned lockfile`)
        await runPnpm(['install', '--lockfile-only', ...(refreshRuntimeLock ? ['--no-frozen-lockfile'] : [])])
      }
    })
    verifyRuntimePatches(BUILD_ROOT, patches)
    if (refreshRuntimeLock && recordDirectory !== undefined) {
      recordRuntimeLockRefresh(pinnedDirectory, recordDirectory, BUILD_ROOT, packageSet)
      return
    }
    const lockfileName = 'pnpm-lock.yaml'
    const lockfile = readFileSync(join(BUILD_ROOT, lockfileName))
    const sha256 = createHash('sha256').update(lockfile).digest('hex')
    console.log(`desktop runtime: lockfile sha256 ${sha256}`)
    const lockContents = lockfile.toString('utf8')
    verifyDesktopCoreLockfile(lockContents, packageSet)
    if (windows) verifyGeneratedRuntimeLock(lockContents, packageSet)
    if (recordDirectory !== undefined) {
      writeFileSync(join(recordDirectory, lockfileName), lockfile, { mode: 0o600 })
      recordPackagingEvent(recordDirectory, {
        type: 'runtime-lockfile', file: lockfileName, sha256, target: targetName, mode: pinnedLock ? 'pinned' : 'unpinned',
      })
    }
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:install', () => runPnpm(['install', '--prod', '--frozen-lockfile', '--trust-lockfile']))
    if ((pinnedLock || windows) && !readFileSync(join(BUILD_ROOT, lockfileName)).equals(lockfile)) {
      throw new Error('desktop runtime: frozen installation changed the verified lockfile')
    }
    const target = desktopTargetPlatform(targetName)
    const paperPanelRelease = process.env.PAPERPANEL_BUILD !== 'test' || process.env.PAPERPANEL_TEST_RELEASE_HOST === '1'
    const sharedPackages = packageSet.packages.filter(entry => !paperPanelRelease || !PAPERPANEL_RELEASE_OMITTED_PACKAGES.has(entry.name))
    const modules = join(BUILD_ROOT, 'node_modules')
    const officeManifest = JSON.parse(readFileSync(join(modules, '@deepseek-ai/libreoffice-kit/package.json'), 'utf8'))
    const officeEngine = selectOfficeEngine(officeManifest, target)
    mkdirSync(DSH_OUTPUT_ROOT, { recursive: true })
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:materialize-modules', async () => {
      const omittedSources = paperPanelRelease ? runtimeSourceOmissions(modules) : new Set<string>()
      cpSync(modules, join(DSH_OUTPUT_ROOT, 'node_modules'), {
        recursive: true, dereference: true,
        filter: (source) => {
          const path = relative(modules, source)
          return !omittedSources.has(path) && desktopRuntimeFileExclusion(path, target, officeEngine, paperPanelRelease) === undefined
        },
      })
    })
    writeFileSync(join(DSH_OUTPUT_ROOT, 'package.json'), `${JSON.stringify({
      name: '@deepseek-ai/dsh-desktop-runtime', private: true, version: release.version, type: 'module',
      dependencies: Object.fromEntries(sharedPackages.map(entry => [entry.name, entry.version])),
    }, undefined, 2)}\n`)
    for (const file of DESKTOP_HOST_RUNTIME_FILES) {
      if (!existsSync(join(DSH_OUTPUT_ROOT, 'node_modules', DESKTOP_HOST_PACKAGE, file))) {
        throw new Error(`desktop runtime: missing private Host file ${file}`)
      }
    }
    if (!existsSync(join(DSH_OUTPUT_ROOT, 'node_modules', '@deepseek-ai', `libreoffice-kit-${officeEngine}`, 'prebuilds.json'))) {
      throw new Error(`desktop runtime: missing required LibreOffice engine ${officeEngine}`)
    }
    if (process.platform === 'darwin' && process.env.DSH_DESKTOP_UNSIGNED !== '1') {
      const cacheDirectory = resolveMacOSSignatureCacheDirectory(process.env, BUILD_PATHS.root)
      await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'sign:dsh-native', () => signMacOSRuntime(DSH_OUTPUT_ROOT, resolveDesktopAppId(process.env), resolveMacOSSigningEnvironment(process.env), target.arch, cacheDirectory))
      await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'sign:primary-native', () => signMacOSRuntime(join(RUNTIME_ROOT, 'primary-runtime'), resolveDesktopAppId(process.env), resolveMacOSSigningEnvironment(process.env), target.arch, cacheDirectory, 'primary'))
    }
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:manifests', () => prepareRuntimeManifests(DSH_OUTPUT_ROOT))
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:primary-smoke', async () => smokePrimaryRuntime(join(RUNTIME_ROOT, 'primary-runtime')))
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:write-descriptor', async () => {
      const writeRuntime = target.platform === 'win32' ? writeDesktopRuntimeAsync : writeDesktopRuntime
      return writeRuntime(DSH_OUTPUT_ROOT, release, sharedPackages.map(entry => entry.name), target)
    })
    const descriptor = await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:verify-before-smoke', () => verifyDesktopRuntime(DSH_OUTPUT_ROOT, release.version, target))
    if (!process.argv.includes('--defer-runtime-smoke')) {
      await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:smoke', () => smokePreparedRuntime(DSH_OUTPUT_ROOT, NODE, RUNTIME_ROOT, descriptor))
      await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:verify-after-smoke', () => verifyDesktopRuntime(DSH_OUTPUT_ROOT, release.version, target))
    }
  } catch (error) {
    if (!refreshRuntimeLock) rmSync(DSH_OUTPUT_ROOT, { recursive: true, force: true })
    throw error
  } finally {
    let cleaned = false
    const cleanup = (): void => {
      try { rmSync(BUILD_ROOT, { recursive: true, force: true }) }
      finally { rmSync(PNPM_BUILD_STATE, { recursive: true, force: true }) }
      cleaned = true
    }
    try { await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:cleanup', async () => cleanup()) }
    finally { if (!cleaned) cleanup() }
  }
}

await main()
