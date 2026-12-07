import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Product name embedded when the client runs without a Web shell. */
export function readConfiguredProductName(): string {
  const configPath = resolve(dirname(fileURLToPath(import.meta.url)), '../../paperpanel.config.json')
  const { productName } = JSON.parse(readFileSync(configPath, 'utf8')) as {
    productName?: unknown
  }
  if (typeof productName !== 'string' || productName.trim() === '') {
    throw new Error('paperpanel.config.json must declare a nonempty productName')
  }
  return productName
}
