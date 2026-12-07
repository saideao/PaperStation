import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWindowsCompileSandbox } from './compile-sandbox.ts'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-workspace'
import type { PaperHostServices } from '@paperpanel/core'

/** Resolve dsh services at the point where a paper operation needs them. */
export function paperHostServices(ctx: Context): PaperHostServices {
  const tempRoot = join(tmpdir(), 'paperstation-preflight')
  return {
    draftCompiler: {
      tempRoot, previewTempRoot: join(process.env.DSH_HOME ?? tempRoot, 'paper-draft-preview'),
      ...(process.platform === 'win32' ? { sandbox: createWindowsCompileSandbox(tempRoot) } : {}),
    },
    async registerWorkspace(folder, name) {
      await ctx.workspaceRegistry.create(folder, name)
    },
    get office() {
      return ctx.get('officeKit') as PaperHostServices['office']
    },
  }
}
