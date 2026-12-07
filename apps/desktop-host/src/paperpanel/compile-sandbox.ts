import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SandboxPathError, sandboxEnvironment, type CompileSandbox, type SandboxVerdict } from '@paperpanel/core/src/services/compile-sandbox.ts'
import { runRenderProcess } from '@paperpanel/core/src/services/render-process.ts'
import { compileWorkDir } from '@paperpanel/core/src/services/render-runner.ts'
import { LocalToolchain } from '@paperpanel/core/src/services/toolchain.ts'

function runnerArgs(): string[] {
  const built = fileURLToPath(import.meta.resolve('@deepseek-ai/dsh-sandbox-windows-acl/runner'))
  if (existsSync(built)) return ['--expose-internals', built]
  const source = fileURLToPath(import.meta.resolve('@deepseek-ai/dsh-sandbox-windows-acl/src/runner.ts'))
  const tsconfig = fileURLToPath(new URL('../../../../tsconfig.base.json', import.meta.url))
  const register = `import { register } from ${JSON.stringify(import.meta.resolve('tsx/esm/api'))}; register({ tsconfig: ${JSON.stringify(tsconfig)} });`
  return ['--expose-internals', '--import', `data:text/javascript,${encodeURIComponent(register)}`, source]
}

async function shortWindowsPath(path: string): Promise<string> {
  const { default: koffi } = await import('koffi')
  const kernel = koffi.load('kernel32.dll')
  const shortPath = kernel.func('uint32_t __stdcall GetShortPathNameW(str16, void *, uint32_t)')
  const capacity = 32_768
  const buffer = Buffer.alloc(capacity * 2)
  const length = shortPath(path, buffer, capacity)
  return length > 0 && length < capacity ? buffer.toString('utf16le', 0, length * 2) : path
}

const checkWrite = `
  const fs = require('node:fs');
  const path = require('node:path');
  fs.writeFileSync('probe-write.txt', 'ok');
  fs.writeFileSync(path.join(process.env.TEMP, 'probe-write.txt'), 'ok');
  try { fs.writeFileSync(process.argv[1], 'unexpected'); } catch (error) {
    if (error.code === 'EACCES' || error.code === 'EPERM') process.exit(0);
    throw error;
  }
  process.exit(1);
`

/** Provide the sandbox override to the assistant's compile check and draft compile services. */
export function createWindowsCompileSandbox(tempRoot: string, tools = new LocalToolchain()): () => Promise<SandboxVerdict> {
  const unavailable = { status: 'sandbox_unavailable' } as const
  let checked: Promise<SandboxVerdict> | undefined
  return () => checked ??= verify().catch(() => unavailable).then((result) => {
    if (result.status !== 'ok') checked = undefined
    return result
  })

  async function verify(): Promise<SandboxVerdict> {
    if (process.platform !== 'win32') return unavailable
    const prefix = runnerArgs()
    const run: NonNullable<CompileSandbox['run']> = async (command, args, options) => {
      const { work, signal, execute = runRenderProcess, timeoutMs = 30_000 } = options
      signal?.throwIfAborted()
      // The runner creates an exclusive low-integrity TEMP below this root. The parent
      // owns the root and can remove it even after killing the runner on timeout or cancel.
      const temp = await mkdtemp(join(dirname(work), 'acl-temp-'))
      let cache: string | undefined
      try {
        cache = await mkdtemp(join(work, '.tex-env-'))
        // MiKTeX's log writer converts its output directory through the Windows code page.
        const compilerCache = /[^\x20-\x7e]/u.test(cache) ? await shortWindowsPath(cache) : cache
        const texmfVar = join(compilerCache, 'texmf-var')
        const env = {
          ...(options.env ?? sandboxEnvironment(work)),
          ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
          TMPDIR: compilerCache,
          TEXMFVAR: texmfVar,
          TEXMFCACHE: texmfVar,
          TEXMFCONFIG: join(compilerCache, 'texmf-config'),
          MIKTEX_USERDATA: join(compilerCache, 'miktex-data'),
          MIKTEX_USERCONFIG: join(compilerCache, 'miktex-config'),
          MIKTEX_MIKTEX_CORE_TEMPDIR: compilerCache,
          MIKTEX_MIKTEX_MPM_AUTOINSTALL: 'f',
        }
        const result = await execute(process.execPath, [...prefix,
          '--workspace', work, '--temp', temp, '--mode', 'workspace-write', '--', command, ...args,
        ], { cwd: work, env, timeoutMs, ...(signal ? { signal } : {}) })
        if (result.code === 127 && /^windows-acl-run:/m.test(result.output)) throw new SandboxPathError('Windows compiler sandbox failed to start')
        return result
      } finally {
        await Promise.all([temp, cache].map(path => path ? rm(path, { recursive: true, force: true }) : undefined))
      }
    }
    const sandbox: CompileSandbox = { texRoots: [], run, shortWindowsPath }
    await mkdir(tempRoot, { recursive: true })
    const probe = await realpath(await mkdtemp(join(tempRoot, 'tex-sandbox-')))
    try {
      const work = join(probe, 'work')
      await mkdir(work)
      const denied = join(probe, 'outside.txt')
      const writes = await run(process.execPath, ['-e', checkWrite, denied], { work })
      if (writes.code !== 0 || !existsSync(join(work, 'probe-write.txt')) || existsSync(denied)) return unavailable
      await writeFile(join(work, 'probe.tex'), '\\documentclass{article}\\begin{document}PaperStation sandbox check.\\end{document}\n')
      const compiled = await compileWorkDir({ kind: 'latex', engine: 'latexmk-pdflatex', relativeMain: 'probe.tex', work,
        timeoutMs: 60_000, reservedCheck: ['probe.tex'], sandbox }, tools, runRenderProcess)
      if (compiled.result.code !== 0 || !existsSync(join(work, compiled.pdfName))) return unavailable
      return { status: 'ok', ...sandbox }
    } finally {
      await rm(probe, { recursive: true, force: true })
    }
  }
}
