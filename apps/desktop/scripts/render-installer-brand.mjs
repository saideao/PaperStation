/** Rasterize the same PaperStation mark used by the renderer in each installer theme and size. */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { PRODUCT } from './product.mjs'

const output = process.argv[2]
if (!output) throw new Error('Expected installer artwork output directory')

/**
 * Center the mark in a bitmap without baking product text into the image.
 * @param {string} theme - Renderer asset variant, light or dark.
 * @param {number} width - Canvas width.
 * @param {number} height - Canvas height.
 * @param {number} size - Square mark viewport size.
 * @param {number} top - Top edge of the mark viewport.
 * @returns {Promise<Buffer>} PNG bytes with transparent background.
 */
async function artwork(theme, width, height, size, top) {
  const source = fileURLToPath(new URL(`../renderer/assets/paperstation-mark-${theme}.svg`, import.meta.url))
  const mark = await sharp(source).resize(size, size).png().toBuffer()
  return sharp({ create: { width, height, channels: 4, background: '#00000000' } })
    .composite([{ input: mark, left: Math.floor((width - size) / 2), top }]).png().toBuffer()
}

for (const theme of ['light', 'dark']) {
  for (const scale of [1, 2]) {
    const name = `brand${theme === 'dark' ? '-dark' : ''}${scale === 2 ? '-2x' : ''}`
    await writeFile(join(output, `${name}.png`), await artwork(theme, 600 * scale, 152 * scale, 144 * scale, 4 * scale))
  }
}
await writeFile(join(output, 'uninstaller-sidebar.png'), await artwork('light', 164, 314, 124, 87))
await writeFile(join(output, 'installer-product.h'), `#pragma once\n#define INSTALLER_PRODUCT_NAME L${JSON.stringify(PRODUCT.productName)}\n`)
