#!/usr/bin/env node
/**
 * PaperPanel preview: rename the product in one step. `paperpanel.config.json` is the one source of the product's
 * names; the desktop shell and packaging read it at build time. The bundled web client's interface texts are plain
 * strings in many packages, so this script rewrites them from the old name to the new one.
 *
 *   node scripts/paperpanel-rename.mjs "New Name"
 *
 * It updates `productName` (and `workspaceFolder` when it equalled the old name) in the config, then every listed
 * file. Data folder and bundle id stay as they are unless edited in the config by hand. Rebuild afterwards.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FILES = [
  'packages/context/harness-dev-context/src/index.ts',
  'apps/desktop/src/product.ts',
  'apps/desktop/renderer/assets/paperpanel-mark.svg',
  'apps/desktop/renderer/assets/welcome-brand.svg',
  'apps/web/index.html',
  'apps/web/public/manifest.webmanifest',
  'apps/web/vite.config.ts',
  'packages/bundle/base/cordis.patch.yml',
  'packages/bundle/web-app/presets/cordis.patch.yml',
  'packages/client/locale/src/locales/de.ts',
  'packages/client/locale/src/locales/en.ts',
  'packages/client/locale/src/locales/es.ts',
  'packages/client/locale/src/locales/fr.ts',
  'packages/client/locale/src/locales/ja.ts',
  'packages/client/locale/src/locales/pt.ts',
  'packages/client/locale/src/locales/ru.ts',
  'packages/client/locale/src/locales/zh.ts',
  'packages/client/ui-chat/src/client/locale.ts',
  'packages/client/ui-model-selection/src/client/locales.ts',
  'packages/client/ui-plugin-manager/src/client/locales.ts',
  'packages/client/ui-settings-account/src/client/locales.ts',
  'packages/client/ui-settings-account/src/client/locales/onboarding.ts',
  'packages/client/ui-settings-models/src/client/locales.ts',
  'packages/client/ui-shortcuts/src/client/locales.ts',
  'packages/client/ui-sidebar-documentpreview/src/client/office/locales.ts',
  'packages/core/system-prompt/src/index.ts',
]

const next = process.argv[2]?.trim()
if (!next) { console.error('usage: node scripts/paperpanel-rename.mjs "New Name"'); process.exit(1) }
const configPath = `${ROOT}paperpanel.config.json`
const config = JSON.parse(readFileSync(configPath, 'utf8'))
const old = config.productName
if (old === next) { console.log('already named', next); process.exit(0) }
config.productName = next
if (config.workspaceFolder === old) config.workspaceFolder = next
writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`)
let changed = 0
for (const file of FILES) {
  const path = `${ROOT}${file}`
  const text = readFileSync(path, 'utf8')
  // The data folder keeps its name (renaming it would hide existing data), so its line is left alone.
  const updated = text.split('\n').map(line => line.includes('PRODUCT_DATA_DIR') ? line : line.split(old).join(next)).join('\n')
  if (updated !== text) { writeFileSync(path, updated); changed++ }
}
console.log(`renamed ${old} -> ${next}: config and ${changed} file(s); rebuild to apply`)
