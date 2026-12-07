import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { inputsHash, markPath, readStamp, root } from '../../scripts/brand.mjs'
import { icons } from '../../scripts/icons.mjs'

const stampOf = async (file: string) => readStamp(await readFile(resolve(root, 'public', file)))

describe('generated brand assets', () => {
  it('og.png matches its inputs (run `pnpm og`)', async () => {
    expect(await stampOf('og.png')).toBe(await inputsHash(new URL('../../scripts/og.mjs', import.meta.url)))
  })

  it.each(icons.map(icon => icon.file))('%s matches its inputs (run `pnpm icons`)', async (file) => {
    expect(await stampOf(file)).toBe(await inputsHash(new URL('../../scripts/icons.mjs', import.meta.url)))
  })

  it('favicon.svg is the mark (run `pnpm icons`)', async () => {
    expect(await readFile(resolve(root, 'public/favicon.svg'), 'utf8')).toBe(await readFile(markPath, 'utf8'))
  })
})
