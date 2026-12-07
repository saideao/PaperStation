/**
 * PaperPanel preview: the product's names for the desktop shell, mirroring `paperpanel.config.json` at the repository
 * root (packaging reads that file directly). The window titles, menus, About, sign-in page, data directory and default
 * workspace folder all read from here. To rename, run `node scripts/paperpanel-rename.mjs "New Name"`: it updates the
 * config, this file and the web client's interface texts together.
 */
export const PRODUCT_NAME: string = 'PaperStation'
export const PRODUCT_DATA_DIR: string = 'PaperPanel Preview'
export const PRODUCT_WORKSPACE_FOLDER: string = 'PaperStation'
/**
 * The folder under Documents before the rename to PaperStation: a user who already has it keeps it (papers and the
 * default workspace stay where they are); only a new install starts in PRODUCT_WORKSPACE_FOLDER.
 */
export const PRODUCT_LEGACY_WORKSPACE_FOLDER: string = 'PaperPanel'
/**
 * The name the keychain entry of Electron's safe storage is made from (「<name> Safe Storage」). It stays the name the
 * saved sign-in was encrypted under, so a rename neither loses the sign-in nor asks the keychain again.
 */
export const PRODUCT_KEYCHAIN_NAME: string = 'PaperPanel'
/** The product's own version (`version` in paperpanel.config.json; keep the two equal), shown in Settings. */
export const PRODUCT_VERSION: string = '0.1.1'
