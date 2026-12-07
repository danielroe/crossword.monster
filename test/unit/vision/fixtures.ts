import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import type { GrayImage } from '../../../app/vision/image'
import { toGray } from '../../../app/vision/image'

export const fixtureDir = fileURLToPath(new URL('../../fixtures/vision/', import.meta.url))

/** Fixture names that have an expected `.grid` file. */
export const gridFixtures = readdirSync(fixtureDir)
  .filter(f => f.endsWith('.grid'))
  .map(f => f.slice(0, -'.grid'.length))

function source(name: string): Buffer | string {
  if (name === 'fixture') {
    const [dataUrl] = JSON.parse(readFileSync(join(fixtureDir, '../image.base64.json'), 'utf8')) as string[]
    return Buffer.from(dataUrl!.replace(/^data:[^,]+,/, ''), 'base64')
  }
  const file = readdirSync(fixtureDir).find(f => f.replace(/\.(?:png|jpe?g|webp)$/, '') === name && f !== `${name}.grid`)
  if (!file) throw new Error(`No image for fixture ${name}`)
  return join(fixtureDir, file)
}

export async function loadGray(name: string): Promise<GrayImage> {
  const { data, info } = await sharp(source(name))
    .flatten({ background: '#ffffff' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return toGray({ width: info.width, height: info.height, data })
}

export function expectedGrid(name: string): string {
  return readFileSync(join(fixtureDir, `${name}.grid`), 'utf8').trim()
}
