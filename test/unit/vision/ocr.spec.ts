import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createWorker, PSM } from 'tesseract.js'
import type { Worker } from 'tesseract.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { encodeBmp } from '../../../app/vision/bmp'
import { gridSlots, readClues, toOcrLines, usableClues } from '../../../app/vision/clues'
import { detectGrid } from '../../../app/vision/grid'
import { flattenBackground, prepareClueSheet } from '../../../app/vision/page'
import { loadDictionary } from '../../../app/vision/spelling'
import { loadGray } from './fixtures'

const cachePath = fileURLToPath(new URL('../../../node_modules/.cache/tesseract', import.meta.url))

let worker: Worker
let dictionary: Set<string>

beforeAll(async () => {
  dictionary = await loadDictionary()
  mkdirSync(cachePath, { recursive: true })
  worker = await createWorker('eng', 1, { cachePath })
  await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: '1' })
}, 120_000)

afterAll(() => worker?.terminate())

async function read(name: string) {
  const gray = await loadGray(name)
  const grid = detectGrid(gray)
  const slots = grid && gridSlots(grid.cells)
  const sheet = prepareClueSheet(gray, grid)
  const { clues } = await readClues({
    slots,
    partitions: sheet.partitions,
    page: async variant => encodeBmp(variant === 'flat' ? flattenBackground(sheet.image) : sheet.image),
    recognise: async (image, rectangle) => {
      const { data } = await worker.recognize(Buffer.from(image), { rectangle }, { blocks: true, text: true })
      return toOcrLines(data.blocks, dictionary)
    },
  })
  return { slots: slots ?? [], clues, confirmed: clues.filter(c => c.verdict === 'ok') }
}

describe('readClues', { timeout: 120_000 }, () => {
  it('should read every clue in a clean screenshot', async () => {
    const { clues } = await read('fixture')
    expect(clues.map(c => `${c.number}${c.direction[0]} ${c.text} ${c.verdict}`)).toEqual([
      '1a England captain\'s present for rummage (4,5) ok',
      '6a Rested for a day (3) ok',
      '8a Fantastic respect for Bond movie (7) ok',
      '9a Feature of William? Big feet! (5) ok',
      '10a Well established, like person at front of the queue (4-8) ok',
      '12a Walk in US state strung out (6) ok',
      '14a Sexy actress for president (6) ok',
      '17a Agent\'s daughter leaving home to pursue a male singer (12) ok',
      '21a English poet\'s children heard (5) ok',
      '22a French explorer in transport row (7) ok',
      '23a Champion golfer embraced by Mickelson (3) ok',
      '24a I enjoy much gravy on my rump of lamb cooked with sage (9) ok',
      '1d Take fewer breaks involving lots of activity (8) ok',
      '2d Sort of canoe for Indian? (5) ok',
      '3d Performer in part is terrific (7) ok',
      '4d A masterpiece written up in outsize letters (6) ok',
      '5d Bound to restrict Roger being heard (5) ok',
      '6d Meeting house not available, right? (7) ok',
      '7d Weak Henry coming into money (4) ok',
      '11d They may be fools under pressure from the south (8) ok',
      '13d Appreciates Slough in lots of publicity (7) ok',
      '15d Well-behaved hospital worker (7) ok',
      '16d US container is made of wood and tin (3-3) ok',
      '18d In short, how Dr Johnson was addressed for tea (5) ok',
      '19d Partly revitalised musical (5) ok',
      '20d Empty pub close to failure (4) ok',
    ])
  })

  it.each([
    'synthetic-photo',
    'telegraph-app-1',
    'telegraph-app-2',
    'telegraph-app-3',
    'telegraph-app-4',
    'telegraph-app-5',
  ])('should confirm every clue in %s', async (name) => {
    const { slots, confirmed } = await read(name)
    expect(confirmed).toHaveLength(slots.length)
  })

  it.each([
    ['telegraph-print-photo', 30],
    ['ft-screenshot', 21],
  ] as const)('should confirm most clues in %s', async (name, minimum) => {
    const { confirmed } = await read(name)
    expect(confirmed.length).toBeGreaterThanOrEqual(minimum)
  })

  it('should keep a partial reading whose clues check out', async () => {
    const { slots, clues } = await read('guardian-photo')
    expect(usableClues(clues, slots).length).toBeGreaterThan(0)
  })

  it.each(['newspaper-in-lap', 'synthetic-worst'])('should drop a reading of %s that is mostly noise', async (name) => {
    const { slots, clues } = await read(name)
    expect(usableClues(clues, slots)).toEqual([])
  })
})
