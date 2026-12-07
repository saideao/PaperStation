/**
 * PaperStation preview (owner 11-17, Cindy a78b476a): every preview before this one showed Chinese whatever the system
 * language, and stored no language choice. A data folder already in use when this version first starts keeps 简体中文
 * (the page stores it as the choice); a new install starts in the system's language. The marker in the data folder
 * keeps the first launch's answer (`returning` or `new`), so a new install is not taken for a returning one on its second
 * launch, and a returning user who quits at the sign-in page before the choice is stored is still returning (Kai 693ee029).
 */
import { join } from 'node:path'

/** The file that says this data folder has been through the decision. */
export const LANGUAGE_MARKER = 'paperstation-language-v1'

/** File operations, injectable for tests. */
export interface MarkerFs {
  existsSync(path: string): boolean
  readFileSync(path: string, encoding: 'utf8'): string
  mkdirSync(path: string, options: { recursive: true }): unknown
  writeFileSync(path: string, data: string): void
}

/**
 * Decide once per data folder, before anything is written to it, and keep the answer.
 * @param root - the Electron data folder.
 * @param dshHome - the harness home inside it.
 * @param fs - file operations.
 * @returns whether this data folder belongs to a user of an earlier preview.
 */
export function returningUserFirstLaunch(root: string, dshHome: string, fs: MarkerFs): boolean {
  const marker = join(root, LANGUAGE_MARKER)
  if (fs.existsSync(marker)) {
    try { return fs.readFileSync(marker, 'utf8').trim() === 'returning' }
    catch { return false }
  }
  // Only a folder someone used has a sign-in file or a workspace list; a new install has neither.
  const returning = fs.existsSync(join(root, 'paperpanel-auth.json')) || fs.existsSync(join(dshHome, 'storages', 'workspace.json'))
  try {
    fs.mkdirSync(root, { recursive: true })
    fs.writeFileSync(marker, returning ? 'returning' : 'new')
  } catch (error) {
    console.warn('paperstation: language marker not written', error)
  }
  return returning
}
