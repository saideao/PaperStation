import { createRequire } from 'node:module'
import { copyFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const hostPath = /(?:^|\/)node_modules\/@deepseek-ai\/dsh-desktop-host\//u
const closedSource = /(?:^|\/)(?:@paperpanel\/(?:core|cli-runtime)|packages\/paperpanel\/(?:core|cli-runtime|prompts))\//u
const sourceMap = /(?:\/[/\*][#@]\s*sourceMappingURL\s*=|["']sourcesContent["']\s*:)/u

/** Verify the built Host and include the distribution terms before the installer is finalized. */
export async function verifyPaperStationPublicPackage(resources) {
  const asar = createRequire(require.resolve('app-builder-lib/package.json'))('@electron/asar')
  const archive = join(resources, 'app.asar')
  const files = asar.listPackage(archive, { isPack: false }).map(path => path.replaceAll('\\', '/').replace(/^\//u, ''))
  const hostEntries = new Map()
  for (const path of files) {
    if (closedSource.test(path)) throw new Error('Public package includes a private workspace tree.')
    const match = hostPath.exec(path)
    if (match === null) continue
    const entry = path.slice(match.index + match[0].length)
    if (/^src(?:\/|$)|\.(?:ts|map|tsbuildinfo)$/u.test(entry)) throw new Error('Public package includes Host source or source maps.')
    if (/^lib\/(?:index\.js|paperpanel\/[^/]+\.js)$/u.test(entry)) hostEntries.set(entry, path)
  }
  for (const entry of ['index.js', 'paperpanel/docx-worker.js', 'paperpanel/advisor-worker.js', 'paperpanel/compile-sandbox.js',
    'paperpanel/assistant-plugin.js', 'paperpanel/native-agent-supervisor.js']) {
    const path = hostEntries.get('lib/' + entry)
    if (path === undefined) throw new Error('Public package is missing a Host entry point.')
    const contents = asar.statFile(archive, path).unpacked
      ? await readFile(join(resources, 'app.asar.unpacked', ...path.split('/')), 'utf8')
      : asar.extractFile(archive, path).toString('utf8')
    if (sourceMap.test(contents)) throw new Error('Public Host bundle includes inline source information.')
  }
  const docs = new URL('../../../', import.meta.url)
  await copyFile(new URL('LICENSE', docs), join(resources, 'LICENSE-AGPL-3.0.txt'))
  await copyFile(new URL('licenses/LICENSE-CORE.md', docs), join(resources, 'LICENSE-PAPERSTATION-COMPONENTS.md'))
}
