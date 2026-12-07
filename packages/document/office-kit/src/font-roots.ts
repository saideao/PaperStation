/** PaperPanel: font roots handed to the LibreOffice kit; dependency-free so check scripts can import it directly. */
import { readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** The Office fonts the kit itself would take from Word (its curated compatibility set, matched by file name). */
const OFFICE_FONT_FILE = new RegExp([
  '^(?:aptos(?:[- ].*)?|arial(?:bd|bi|i)?|calibri(?:b|i|z|l|li)?|cambria(?:b|i|z)?|cour(?:bd|bi|i)?|deng(?:b|l)?',
  '|fangsong|kaiti|msjh(?:bd)?|msyh(?:bd|l)?|segoeui(?:b|i|z|l|li|sb|sbi|sl|sli)?|simhei|simsunb?|symbol',
  '|times(?:bd|bi|i)?|wingdings(?: [23])?|wingdng[23])\\.(?:ttf|otf|ttc|otc)$',
].join(''), 'iu')

/**
 * PaperPanel: macOS font roots given to the kit explicitly. Left to its defaults, the kit also reads the Office cloud
 * font cache under ~/Library/Group Containers, which macOS guards with an "access data from other apps" prompt; the
 * read blocks until someone answers it. Listing the roots ourselves skips that cache; Word's bundled compatibility
 * fonts are still added, after the system ones, as the kit does.
 * @returns the roots on macOS, undefined elsewhere so the kit keeps its platform defaults.
 */
export function macFontDirectories(platform = process.platform, home = homedir()): string[] | undefined {
  if (platform !== 'darwin') return undefined
  const assets = '/System/Library/AssetsV2'
  const list = (path: string): string[] => { try { return readdirSync(path).sort() } catch { return [] } }
  const word = ['/Applications', join(home, 'Applications')]
    .map(root => join(root, 'Microsoft Word.app/Contents/Resources/DFonts'))
    .find((path) => { try { return statSync(path).isDirectory() } catch { return false } })
  return [
    '/System/Library/Fonts', '/Library/Fonts', join(home, 'Library/Fonts'),
    ...list(assets).filter(name => /^com_apple_MobileAsset_Font\d*$/u.test(name)).map(name => join(assets, name)),
    ...word === undefined ? [] : list(word).filter(name => OFFICE_FONT_FILE.test(name)).map(name => join(word, name)),
  ]
}
