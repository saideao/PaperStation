/** PaperPanel preview: packaging reads the product's names from the one repository config file. */
import { readFileSync } from 'node:fs'

/** @type {{ productName: string, version: string, artifactNamePrefix: string, bundleId: string, dataDirName: string, workspaceFolder: string }} */
export const PRODUCT = JSON.parse(readFileSync(new URL('../../../paperpanel.config.json', import.meta.url), 'utf8'))
