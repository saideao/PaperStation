import { defineConfig } from 'tsdown'

// Package builds use the same flavor as the Electron Main bundle.
const paperPanelBuild = JSON.stringify(process.env.PAPERPANEL_BUILD === 'test' ? 'test'
    : process.env.PAPERPANEL_BUILD === 'development' ? 'development' : 'release')

const bundle = (entry: string, outDir: string) => ({
  entry: [entry],
  outDir,
  format: ['esm'] as const,
  outputOptions: { codeSplitting: false },
  platform: 'node' as const,
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: false,
  minify: process.env.PAPERSTATION_PUBLIC_RELEASE === '1' && { mangle: { keepNames: true } },
  sourcemap: false,
  define: { 'process.env.PAPERPANEL_BUILD': paperPanelBuild },
})

export default defineConfig([
  ...['index', 'cli'].map(name => bundle('lib/types/' + name + '.js', 'lib')),
  // PaperPanel: the Word reader worker is its own file (worker_threads loads it by URL).
  bundle('lib/types/paperpanel/docx-worker.js', 'lib/paperpanel'),
  // PaperPanel: the Word tracked-change worker, beside the reader worker.
  bundle('lib/types/paperpanel/advisor-worker.js', 'lib/paperpanel'),
  // PaperPanel: the paper assistant plugin, loaded by name through the package's ./paperpanel-assistant export.
  bundle('lib/types/paperpanel/assistant-plugin.js', 'lib/paperpanel'),
  bundle('lib/types/paperpanel/compile-sandbox.js', 'lib/paperpanel'),
  { ...bundle('lib/types/paperpanel/native-agents/supervisor.js', 'lib/paperpanel'),
    entry: { 'native-agent-supervisor': 'lib/types/paperpanel/native-agents/supervisor.js' } },
])
