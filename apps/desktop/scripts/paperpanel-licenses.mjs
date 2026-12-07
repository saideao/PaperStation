// PaperStation: the open-source notices the app ships (Settings → 关于 → 开源许可). Written into the packaged app's
// Resources by electron-builder's afterPack hook, before signing, from what the package actually carries:
//   paperstation-licenses.txt — plain text in Max's order (brand/licenses-page/README.md): the harness's MIT notice,
//     Electron (Chromium's notices are their own file, below), every package (app.asar, app.asar.unpacked, the bundled
//     runtime's npm and Python packages) by name as `名字 版本 — 许可` paragraphs, the fonts, the source offers
//     (LibreOffice MPL-2.0, libvips LGPL-3.0);
//   LICENSES.chromium.html — the unmodified Electron notice, in the app resources on Mac or beside the Windows executable.
import { createRequire } from 'node:module'
import { copyFile, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, dirname, join, posix, relative, sep } from 'node:path'
import { CHROMIUM_NOTICE, chromiumNoticePath } from '../src/chromium-notice.ts'

const require = createRequire(import.meta.url)
const LICENSE_FILE = /^(licen[cs]e|copying|notice|unlicense)([.-].*)?$/iu
const RULE = '='.repeat(72)
const THIN = '-'.repeat(72)

/** The license field of a package.json, as one line. */
function licenseOf(manifest) {
  const value = manifest.license ?? manifest.licenses
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(item => typeof item === 'string' ? item : item?.type).filter(Boolean).join(' OR ')
  if (value !== null && typeof value === 'object' && typeof value.type === 'string') return value.type
  return '未写明（见下方许可文本）'
}

/** Read every package (package.json under a node_modules directory) inside app.asar, its unpacked files included. */
async function asarPackages(resourcesDir) {
  // electron-builder's own copy (app-builder-lib depends on it); the desktop package does not list it.
  const asar = createRequire(require.resolve('app-builder-lib/package.json'))('@electron/asar')
  const archive = join(resourcesDir, 'app.asar')
  const unpacked = join(resourcesDir, 'app.asar.unpacked')
  const files = asar.listPackage(archive, { isPack: false }).map(path => path.split(sep).join('/').replace(/^\//u, ''))
  const read = async (path) => {
    const outside = join(unpacked, ...path.split('/'))
    if (existsSync(outside)) return readFile(outside, 'utf8')
    return asar.extractFile(archive, path).toString('utf8')
  }
  const byDir = new Map()
  for (const path of files) {
    const dir = posix.dirname(path)
    if (!byDir.has(dir)) byDir.set(dir, [])
    byDir.get(dir).push(posix.basename(path))
  }
  const packages = []
  // Font licenses sit beside the fonts, not at a package's root (Montserrat-OFL.txt, pdf.js's LICENSE_FOXIT and
  // LICENSE_LIBERATION).
  const fonts = []
  for (const path of files.filter(file => /(^|\/)([^/]*-OFL\.txt|LICENSE_FOXIT|LICENSE_LIBERATION|OFL\.txt)$/u.test(file))) {
    try { fonts.push([path, await read(path)]) } catch { /* unreadable */ }
  }
  for (const [dir, names] of byDir) {
    if (!names.includes('package.json') || !/(^|\/)node_modules\/(@[^/]+\/)?[^/@][^/]*$/u.test(dir)) continue
    let manifest
    try { manifest = JSON.parse(await read(`${dir}/package.json`)) } catch { continue }
    if (typeof manifest.name !== 'string' || typeof manifest.version !== 'string') continue
    const texts = []
    for (const name of names.filter(file => LICENSE_FILE.test(file)).sort()) {
      try { texts.push([name, await read(`${dir}/${name}`)]) } catch { /* unreadable: listed without text */ }
    }
    packages.push({ name: manifest.name, version: manifest.version, license: licenseOf(manifest), texts })
  }
  return { packages, fonts }
}

/** Walk a directory, calling `visit` with each file (directories it returns true for are skipped). */
async function walk(root, visit, skip = () => false) {
  let entries
  try { entries = await readdir(root, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    const path = join(root, entry.name)
    if (entry.isDirectory()) { if (!skip(path)) await walk(path, visit, skip) } else if (entry.isFile()) await visit(path)
  }
}

/** The bundled runtime: its node_modules packages and Python's dist-info, plus Node.js's and Python's own notices. */
async function runtimeParts(resourcesDir) {
  const root = join(resourcesDir, 'runtime')
  const packages = []
  const python = []
  const own = []
  const seen = new Set()
  await walk(root, async (path) => {
    const name = basename(path)
    if (name === 'package.json' && /[\\/]node_modules[\\/](@[^\\/]+[\\/])?[^\\/]+[\\/]package\.json$/u.test(path)) {
      let manifest
      try { manifest = JSON.parse(await readFile(path, 'utf8')) } catch { return }
      const key = `${String(manifest.name)}@${String(manifest.version)}`
      if (typeof manifest.name !== 'string' || seen.has(key)) return
      seen.add(key)
      const dir = dirname(path)
      const texts = []
      for (const file of (await readdir(dir)).filter(file => LICENSE_FILE.test(file)).sort()) texts.push([file, await readFile(join(dir, file), 'utf8')])
      packages.push({ name: manifest.name, version: manifest.version, license: licenseOf(manifest), texts })
    } else if (name === 'METADATA' && /\.dist-info$/u.test(dirname(path))) {
      const meta = await readFile(path, 'utf8')
      const field = key => new RegExp(`^${key}: (.*)$`, 'mu').exec(meta)?.[1]?.trim()
      const dir = dirname(path)
      const texts = []
      await walk(dir, async (file) => { if (LICENSE_FILE.test(basename(file))) texts.push([relative(dir, file), await readFile(file, 'utf8')]) })
      // License-Expression, else the OSI classifier, else License when it is a short name (some put the whole text there).
      const classifier = /^Classifier: License :: (?:OSI Approved :: )?(.*)$/mu.exec(meta)?.[1]?.trim()
      const short = field('License')?.split('\n')[0]
      const license = field('License-Expression') ?? classifier ?? (short !== undefined && short.length <= 60 ? short : undefined)
      python.push({ name: field('Name') ?? basename(dir), version: field('Version') ?? '', license: license ?? '见下方许可文本', texts })
    } else if (/^LICENSE(\.txt)?$/u.test(name) && /[\\/](node|python)[^\\/]*[\\/]?/iu.test(relative(root, path)) && !/[\\/](node_modules|site-packages)[\\/]/u.test(path)) {
      own.push([relative(root, path), await readFile(path, 'utf8')])
    }
  }, path => /[\\/]__pycache__$/u.test(path))
  return { packages, python, own }
}

const section = (title, body) => `${RULE}\n${title}\n${RULE}\n\n${body.trim()}\n\n`
const byName = (a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`)
// A copyright line: 「Copyright 2020 …」「Copyright (c) …」「© …」, not a sentence of the license that mentions copyright.
const COPYRIGHT = /^\s*(?:(?:Copyright|COPYRIGHT)\s*(?:\(c\)|\(C\)|©|[A-Z0-9])|©|\([cC]\)\s*\d)/u
/** A license text with its copyright lines taken out, for telling repeated licenses apart from new ones. */
const body = text => text.split('\n').filter(line => !COPYRIGHT.test(line)).join(' ').replace(/\s+/gu, ' ').trim()

/**
 * Packages as paragraphs: `名字 版本 — 许可` first, then the license text; a license text already shown above keeps
 * only its copyright lines and 「许可文本同上：<许可>」 (Max 79045266), so the copyright notices all stay.
 */
function paragraphs(items) {
  const shown = new Set()
  return items.map((item) => {
    const lines = [`${item.name} ${item.version} — ${item.license}`]
    for (const [, text] of item.texts) {
      const key = body(text)
      if (key !== '' && shown.has(key)) {
        const copyright = text.split('\n').map(line => line.trim()).filter(line => COPYRIGHT.test(line))
        lines.push(...copyright, `许可文本同上：${item.license}`)
      } else {
        shown.add(key)
        lines.push(text.trim())
      }
    }
    return lines.join('\n')
  }).join('\n\n')
}

/**
 * Write the notices into a packaged app.
 * @param {string} resourcesDir - the app's Resources directory (after packing, before signing).
 * @param {{ electronDist: string, repoRoot: string, platform: NodeJS.Platform }} sources - Electron's distribution, repository root, and target platform.
 * @returns {Promise<{ packages: number, python: number, runtime: number }>} counts, for the build log.
 */
export async function writePaperStationLicenses(resourcesDir, { electronDist, repoRoot, platform }) {
  const harness = await readFile(join(repoRoot, 'LICENSE'), 'utf8')
  const electron = await readFile(join(electronDist, 'LICENSE'), 'utf8')
  const electronVersion = await readFile(join(electronDist, 'version'), 'utf8').then(text => text.trim()).catch(() => '')
  const chromium = chromiumNoticePath(resourcesDir, platform)
  if (platform !== 'win32' || !existsSync(chromium)) await copyFile(join(electronDist, CHROMIUM_NOTICE), chromium)
  const { packages: found, fonts } = await asarPackages(resourcesDir)
  const packages = found.sort(byName)
  const unique = [...new Map(packages.map(item => [`${item.name}@${item.version}`, item])).values()]
  const runtime = await runtimeParts(resourcesDir)
  const vips = unique.find(item => item.name.startsWith('@img/sharp-libvips-'))
  const office = unique.find(item => /^@deepseek-ai\/libreoffice-kit-/u.test(item.name))
  const officeSource = office === undefined ? undefined
    : await readFile(join(resourcesDir, 'app.asar.unpacked', 'dsh', 'node_modules', ...office.name.split('/'), 'sources', 'core-source.json'), 'utf8')
      .then(text => JSON.parse(text)).catch(() => undefined)
  // Max's order (brand/licenses-page/README.md): the harness first, Electron and Chromium, the packages by name, fonts,
  // then the source offers.
  const all = [...unique, ...runtime.packages, ...runtime.python].sort(byName)
  const text = [
    'PaperStation 使用的开源软件\n\nPaperStation 基于下列开源软件构建，并依照各自的许可分发。\n\n',
    section('DeepSeek Harness（PaperStation 所基于的底座）', `DeepSeek Harness — MIT\n${harness}`),
    // The 「打开」 link shows Chromium's original HTML notice.
    section('Electron 与 Chromium', `Electron ${electronVersion} — MIT\n${electron.trim()}`),
    section(`应用中的开源软件包（${all.length} 个）`, [
      paragraphs(all),
      ...runtime.own.map(([file, notice]) => `${file.includes('node') ? 'Node.js' : 'Python'} — 见下\n${notice.trim()}`),
    ].join('\n\n')),
    section('字体', [
      '应用随附的字体：KaTeX 的数学字体（SIL Open Font License 1.1，随 katex 包分发）；Montserrat（SIL Open Font License 1.1）；'
        + 'pdf.js 自带的标准字体（Foxit 和 Liberation，各自的许可见下）；LibreOffice 自带的 OpenSymbol（随 LibreOffice 分发，许可见其第三方声明）。'
        + '应用不随附任何系统字体或商业字体。',
      // The same license file shipped in several places is shown once.
      ...[...new Map(fonts.map(([file, notice]) => [notice.trim(), file])).entries()].map(([notice, file]) => `${posix.basename(file)}\n${notice}`),
    ].join('\n\n')),
    section('源码获取方式', [
      office === undefined ? '' : `LibreOffice（${office.name} ${office.version}，许可 MPL-2.0）：本应用用它处理 Word 等文档。LibreOffice 的源码可以从 ${officeSource?.repository ?? 'https://github.com/LibreOffice/core'} 获取，所用版本为 ${officeSource?.revision ?? '（见应用内 sources/core-source.json）'}；我们对它的修改随应用一起分发，位于该包的 sources/core-changes.patch。`,
      vips === undefined ? '' : `libvips（${vips.name} ${vips.version}，许可 LGPL-3.0-or-later）：本应用用它处理图片附件。libvips 的源码可以从 https://github.com/libvips/libvips 获取，构建方式见 https://github.com/lovell/sharp-libvips 中对应 ${vips.version} 的版本。它以单独的动态库形式随应用分发（app.asar.unpacked 下的 libvips-cpp.*.dylib）。`,
    ].filter(Boolean).join('\n\n')),
  ].join('')
  await writeFile(join(resourcesDir, 'paperstation-licenses.txt'), text, 'utf8')
  return { packages: unique.length, python: runtime.python.length, runtime: runtime.packages.length, bytes: Buffer.byteLength(text) }
}
