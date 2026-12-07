/** Guard the visible Windows brand without inspecting internal runtime names or upstream license notices. */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, mkdtemp, open, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { inflateRawSync } from 'node:zlib'
import { PRODUCT } from './product.mjs'

const requireBuilder = createRequire(createRequire(import.meta.url).resolve('app-builder-lib/package.json'))
const legacyBrand = /deepseek\s+harness/iu
const icons = {
  // Approved PaperStation artwork, not hashes of whichever files happened to be copied into the package.
  'icon.png': '40cca03561a5c9aa8ad0fa87f725d1f610673aba08c7daf814eb833fab8e6faa',
  'tray.ico': 'ac3a9b14e16c9418d0d63cd1cbaa19acd6cc172389fc84eeaa2dfcb36cf69f41',
  executable: 'd01269ada1b7158b0743f39723edf0f07c70d57c23c9cd59991151f95ed0179d',
}
const artwork = ['brand.bmp', 'brand-2x.bmp', 'brand-dark.bmp', 'brand-dark-2x.bmp']
const nsisSignature = Buffer.from('\xef\xbe\xad\xdeNullsoftInst', 'latin1')
const exec = promisify(execFile)
const utf16 = new TextDecoder('utf-16le', { ignoreBOM: true })

/**
 * Reject an upstream product name where it would be displayed as the installed product.
 * @param {string} text - Visible installer, uninstaller or application branding text.
 * @param {string} surface - Resource or field name to include in a diagnostic.
 */
export function verifyWindowsBrandText(text, surface) {
  if (legacyBrand.test(text)) throw new Error(`Windows branding: legacy product name in ${surface}`)
}

export function verifyWindowsBrandBytes(bytes, surface) {
  verifyWindowsBrandText(bytes.toString('utf8'), surface)
  // NSIS strings start on either alignment. Node's Buffer UTF-16 decoder can crash on odd offsets on Windows.
  for (const offset of [0, 1]) {
    const aligned = bytes.subarray(offset)
    verifyWindowsBrandText(utf16.decode(aligned.subarray(0, aligned.length - (aligned.length % 2))), surface)
  }
}

function verifyIcon(bytes, expected, surface) {
  if (createHash('sha256').update(bytes).digest('hex') !== expected) {
    throw new Error(`Windows branding: ${surface} differs from the approved PaperStation icon`)
  }
}

async function verifySetupExecutable(path, surface) {
  // A pinned NSIS stub and its compressed metadata precede the large application payload.
  const handle = await open(path, 'r')
  const prefix = Buffer.alloc(1024 * 1024)
  let bytesRead
  try { ({ bytesRead } = await handle.read(prefix)) } finally { await handle.close() }
  const bytes = prefix.subarray(0, bytesRead)
  const start = bytes.indexOf(nsisSignature)
  if (start < 4 || start + 28 > bytes.length) throw new Error(`Windows branding: no NSIS header in ${surface}`)
  const uncompressed = bytes.readUInt32LE(start + 16)
  const block = bytes.readUInt32LE(start + 24)
  const length = block & 0x7fff_ffff
  if (start + 28 + length > bytes.length || uncompressed > prefix.length) {
    throw new Error(`Windows branding: unsupported NSIS metadata size in ${surface}`)
  }
  const header = bytes.subarray(start + 28, start + 28 + length)
  const metadata = (block >>> 31) === 1 ? inflateRawSync(header, { maxOutputLength: uncompressed }) : header
  if (metadata.length !== uncompressed) throw new Error(`Windows branding: invalid NSIS metadata length in ${surface}`)
  verifyWindowsBrandBytes(metadata, `${surface} UI strings`)

  const { NtExecutable, NtExecutableResource, Resource } = requireBuilder('resedit')
  const { entries } = NtExecutableResource.from(NtExecutable.from(bytes, { ignoreCert: true }))
  const versions = Resource.VersionInfo.fromEntries(entries).flatMap(version =>
    version.getAllLanguagesForStringValues().map(language => version.getStringValues(language)))
  if (!versions.length || versions.some(version => [version.ProductName, version.CompanyName, version.FileDescription]
    .some(value => value !== PRODUCT.productName))) {
    throw new Error(`Windows branding: expected PaperStation name, publisher and description in ${surface}`)
  }
  verifyIcon(Buffer.concat(entries.filter(entry => entry.type === 3).sort((a, b) => Number(a.id) - Number(b.id))
    .map(entry => Buffer.from(entry.bin))), icons.executable, `${surface} executable icon`)
}

/**
 * Verify the unpacked desktop's visible resources and absence of a release CLI launcher.
 * @param {string} resources - Packaged application's resources directory.
 * @param {boolean} release - Whether the package omits the desktop CLI.
 */
export async function verifyWindowsAppBrand(resources, release) {
  for (const name of ['icon.png', 'tray.ico']) verifyIcon(await readFile(join(resources, name)), icons[name], name)
  const { extractFile } = requireBuilder('@electron/asar')
  const archive = join(resources, 'app.asar')
  const manifest = JSON.parse(extractFile(archive, 'package.json').toString('utf8'))
  if (manifest.author?.name !== PRODUCT.productName || manifest.description !== PRODUCT.productName) {
    throw new Error('Windows branding: expected PaperStation application publisher and description')
  }
  const shells = ['welcome', 'mandatory-update', 'policy-login-loading', 'update-dialog'].map(name =>
    join('renderer', `${name}.html`))
  shells.push(join('dsh', 'node_modules', '@deepseek-ai', 'dsh-web-frontend', 'dist', 'index.html'))
  for (const file of shells) verifyWindowsBrandText(extractFile(archive, file).toString('utf8'), file)
  if (release) {
    const cli = join(resources, 'runtime', 'cli')
    const exists = await access(cli).then(() => true, error => {
      if (error.code !== 'ENOENT') throw error
      return false
    })
    if (exists) throw new Error('Windows branding: release must not ship a global dsh command launcher')
  }
}

async function sevenZip() {
  const installed = join(process.env.ProgramFiles ?? 'C:/Program Files', '7-Zip', '7z.exe')
  return access(installed).then(() => installed, error => {
    if (error.code !== 'ENOENT') throw error
    return '7z.exe'
  })
}

async function extract(archive, directory, files) {
  try {
    await exec(await sevenZip(), ['e', '-tNsis', '-y', '-r', '-bb0', `-o${directory}`, archive, ...files],
      { windowsHide: true, timeout: 60_000 })
  } catch (error) {
    throw new Error('Windows branding: NSIS extraction failed; install full 7-Zip (7z.exe, not 7za.exe)', { cause: error })
  }
}

/**
 * Verify completed NSIS installer and its actual embedded uninstaller and artwork without executing either.
 * @param {string} installer - Finished NSIS artifact.
 * @param {string} prepared - Directory containing the artwork generated from the shared renderer marks.
 */
export async function verifyWindowsInstallerBrand(installer, prepared) {
  await verifySetupExecutable(installer, 'installer')
  const scratch = await mkdtemp(join(tmpdir(), 'paperstation-brand-'))
  try {
    const uninstallerName = `Uninstall ${PRODUCT.productName}.exe`
    await extract(installer, scratch, [...artwork, uninstallerName, 'window-frame.dll'])
    for (const name of artwork) {
      if (!(await readFile(join(scratch, name))).equals(await readFile(join(prepared, name)))) {
        throw new Error(`Windows branding: installer embedded unexpected artwork in ${name}`)
      }
    }
    verifyWindowsBrandBytes(await readFile(join(scratch, 'window-frame.dll')), 'native installer helper')
    const uninstaller = join(scratch, uninstallerName)
    await verifySetupExecutable(uninstaller, 'uninstaller')
    await extract(uninstaller, scratch, ['modern-wizard.bmp'])
    if (!(await readFile(join(scratch, 'modern-wizard.bmp'))).equals(await readFile(join(prepared, 'uninstaller-sidebar.bmp')))) {
      throw new Error('Windows branding: uninstaller embedded unexpected sidebar artwork')
    }
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}
