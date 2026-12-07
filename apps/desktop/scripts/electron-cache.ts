/** Verify Electron using the checksum shipped by the pinned npm package. */

import { downloadArtifact } from '@electron/get'

interface ElectronArchive {
  readonly cacheRoot: string
  readonly version: string
  readonly platform: 'darwin' | 'win32'
  readonly arch: 'arm64' | 'x64'
  readonly checksums: Readonly<Record<string, string>>
}

/**
 * Resolve the verified distribution from the Electron download cache.
 * @param options - Pinned Electron distribution and its npm package checksums.
 * @returns Path to the verified ZIP.
 */
export function cachedElectronArchive({ cacheRoot, version, platform, arch, checksums }: ElectronArchive): Promise<string> {
  const filename = `electron-v${version}-${platform}-${arch}.zip`
  const checksum = checksums[filename]
  if (typeof checksum !== 'string' || !/^[a-f0-9]{64}$/u.test(checksum)) {
    throw new Error(`desktop runtime: installed Electron ${version} has no valid checksum for ${filename}`)
  }
  return downloadArtifact({
    version, platform, arch, artifactName: 'electron', cacheRoot,
    checksums: { [filename]: checksum },
    downloader: {
      download: () => Promise.reject(new Error(
        `desktop runtime: missing or invalid ${filename} in the Electron cache at ${cacheRoot}`,
      )),
    },
  })
}
