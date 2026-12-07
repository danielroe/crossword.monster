import { copyFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Renderer } from '@takumi-rs/core'
import { inputsHash, markPath, readMark, readTheme, root, stamp } from './brand.mjs'

/**
 * `scale` is the share of the tile the mark covers. Maskable icons are cropped to a circle 80% of
 * the tile wide, which a square fits inside at 56%.
 */
export const icons = [
  { file: 'favicon-96x96.png', size: 96, scale: 1 },
  { file: 'apple-touch-icon.png', size: 180, scale: 0.7, tile: true },
  { file: 'web-app-manifest-192x192.png', size: 192, scale: 0.56, tile: true },
  { file: 'web-app-manifest-512x512.png', size: 512, scale: 0.56, tile: true },
]

export async function render({ size, scale, tile }, format = 'png') {
  const [{ colours }, src] = await Promise.all([readTheme(), readMark()])
  const mark = Math.round(size * scale)
  const background = tile ? colours['room-900'] : 'transparent'
  const html = `<div style="display:flex;width:100%;height:100%;align-items:center;justify-content:center;background:${background}"><img src="${src}" width="${mark}" height="${mark}"></div>`
  const image = await new Renderer().render(html, { width: size, height: size, format })
  return format === 'png' ? stamp(image, await inputsHash(import.meta.url)) : image
}

if (import.meta.main) {
  for (const icon of icons) {
    await writeFile(resolve(root, 'public', icon.file), await render(icon))
  }
  await writeFile(resolve(root, 'public/favicon.ico'), await render({ size: 32, scale: 1 }, 'ico'))
  await copyFile(markPath, resolve(root, 'public/favicon.svg'))
  console.log(`wrote favicon.svg, favicon.ico, ${icons.map(icon => icon.file).join(', ')}`)
}
