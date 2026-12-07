import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32 } from 'node:zlib'

export const root = resolve(import.meta.dirname, '..')
export const markPath = resolve(root, 'app/assets/crossword-monster.svg')
const cssPath = resolve(root, 'app/assets/css/main.css')
const stampKey = 'crossword.monster'

export async function readTheme() {
  const css = await readFile(cssPath, 'utf8')
  const block = css.match(/@theme\s*\{([^}]*)\}/)?.[1] ?? ''
  const colours = Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]))
  return { block, colours }
}

export async function readMark() {
  return `data:image/svg+xml;base64,${(await readFile(markPath)).toString('base64')}`
}

/**
 * Hashes everything a generated asset is rendered from: the generating script, the mark and the
 * `@theme` tokens.
 */
export async function inputsHash(scriptUrl) {
  const hash = createHash('sha256')
  hash.update(await readFile(fileURLToPath(scriptUrl)))
  hash.update(await readFile(markPath))
  hash.update((await readTheme()).block)
  return hash.digest('hex').slice(0, 16)
}

/** Adds a `tEXt` chunk carrying `value` to a PNG, just before `IEND`. */
export function stamp(png, value) {
  const body = Buffer.concat([Buffer.from('tEXt'), Buffer.from(`${stampKey}\0${value}`, 'latin1')])
  const chunk = Buffer.alloc(body.length + 8)
  chunk.writeUInt32BE(body.length - 4, 0)
  body.copy(chunk, 4)
  chunk.writeUInt32BE(crc32(body), body.length + 4)
  const end = png.length - 12
  return Buffer.concat([png.subarray(0, end), chunk, png.subarray(end)])
}

/** Reads the value written by `stamp`, if any. */
export function readStamp(png) {
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset)
    const type = png.toString('latin1', offset + 4, offset + 8)
    if (type === 'tEXt') {
      const [key, value] = png.toString('latin1', offset + 8, offset + 8 + length).split('\0')
      if (key === stampKey) return value
    }
    offset += length + 12
  }
}
