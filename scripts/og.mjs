import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Renderer } from '@takumi-rs/core'
import { createUnifont, providers } from 'unifont'
import { inputsHash, readMark, readTheme, root, stamp } from './brand.mjs'

const output = resolve(root, 'public/og.png')
const size = { width: 1200, height: 630 }

const copy = {
  title: 'Solve paper crosswords on your phone',
  description: 'Take a photo of the grid and the clues. Nothing is uploaded.',
}

const pattern = [
  '...#.',
  '.#.#.',
  '.....',
  '.#.#.',
  '.#...',
]
const selected = { row: 2, col: 4 }
const cell = 96

async function loadFonts() {
  const unifont = await createUnifont([providers.google()])
  const files = new Set()
  for (const [family, weights] of [['Archivo', ['400', '600']], ['Literata', ['400']]]) {
    const { fonts } = await unifont.resolveFont(family, { weights, styles: ['normal'], subsets: ['latin'] })
    for (const face of fonts) {
      const source = face.src.find(src => 'url' in src && src.format === 'woff2')
      if (source) files.add(source.url)
    }
  }
  return Promise.all([...files].map(async url => Buffer.from(await (await fetch(url)).arrayBuffer())))
}

function grid(colour, mark) {
  const rows = pattern.map(line => [...line])
  const open = (row, col) => rows[row]?.[col] !== undefined && rows[row][col] !== '#'
  let next = 1
  return rows.flatMap((line, row) => line.map((character, col) => {
    if (character === '#') return `<div style="background:${colour['ink-900']}"></div>`
    const starts = (!open(row, col - 1) && open(row, col + 1)) || (!open(row - 1, col) && open(row + 1, col))
    const number = starts ? next++ : undefined
    if (row === 0 && col === 0) return `<img src="${mark}" width="${cell}" height="${cell}">`
    const background = row === selected.row
      ? col === selected.col ? colour['lamp-100'] : colour['plate-200']
      : colour['plate-50']
    return `<div style="position:relative;display:flex;background:${background}">${
      number ? `<span style="position:absolute;left:7px;top:4px;font-size:22px;font-weight:600;color:${colour['ink-700']}">${number}</span>` : ''
    }</div>`
  })).join('')
}

export async function render() {
  const [{ colours: colour }, mark, fonts] = await Promise.all([readTheme(), readMark(), loadFonts()])
  const html = `
    <div style="display:flex;width:100%;height:100%;align-items:center;justify-content:space-between;padding:0 80px;background:${colour['room-900']};font-family:Archivo">
      <div style="display:flex;flex-direction:column;width:470px">
        <p style="margin:0;font-size:30px;font-weight:600;color:${colour['plate-100']}">crossword.monster</p>
        <p style="margin:36px 0 0;font-family:Literata;font-size:64px;line-height:1.08;color:${colour['plate-100']}">${copy.title}</p>
        <p style="margin:28px 0 0;font-size:27px;line-height:1.45;color:${colour['steel-300']}">${copy.description}</p>
      </div>
      <div style="display:flex;padding:14px;background:${colour['plate-100']};box-shadow:0 0 0 1px ${colour['room-700']}">
        <div style="display:grid;grid-template-columns:repeat(${pattern.length},${cell}px);grid-auto-rows:${cell}px;gap:2px;padding:2px;background:${colour['plate-300']}">
          ${grid(colour, mark)}
        </div>
      </div>
    </div>`
  const png = await new Renderer().render(html, { ...size, fonts })
  return stamp(png, await inputsHash(import.meta.url))
}

if (import.meta.main) {
  await writeFile(output, await render())
  console.log(`wrote ${output}`)
}
