/**
 * PaperPanel preview: the folder under Documents that holds the default workspace and the papers. After the rename to
 * PaperStation a new install uses `Documents/PaperStation`; a user who already has `Documents/PaperPanel` keeps it, so
 * nothing moves and nothing is found twice.
 */
import { join } from 'node:path'

/**
 * @param documents - the user's Documents directory.
 * @param current - the folder name for a new install.
 * @param legacy - the folder name used before the rename.
 * @param exists - whether a path exists (fs.existsSync; replaced in tests).
 * @returns the folder name to use.
 */
export function documentsFolder(documents: string, current: string, legacy: string, exists: (path: string) => boolean): string {
  return exists(join(documents, legacy)) ? legacy : current
}
