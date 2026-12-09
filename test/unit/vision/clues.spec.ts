import { describe, expect, it } from 'vitest'
import { assignCellNumbers } from '../../../app/utils/grid-utils'
import type { OcrLine, Slot } from '../../../app/vision/clues'
import { gridSlots, joinHangingNumbers, mergeReadings, parseClues, readClues, resolveClue, toOcrLines, usableClues } from '../../../app/vision/clues'
import { expectedGrid } from './fixtures'

const cellsFrom = (text: string) => text.split('\n').map(row => [...row].map(ch => ({ isBlack: ch === '#' })))

describe('gridSlots', () => {
  it('should number entries the same way as the playable grid', () => {
    const cells = cellsFrom(expectedGrid('telegraph-app-1'))
    const numbered = assignCellNumbers(cells).flat().map(c => c.number).filter(Boolean)
    expect([...new Set(gridSlots(cells).map(s => s.number))]).toEqual(numbered)
  })

  it('should report entry lengths', () => {
    expect(gridSlots(cellsFrom('...\n.#.\n...'))).toEqual([
      { number: 1, direction: 'across', length: 3 },
      { number: 1, direction: 'down', length: 3 },
      { number: 2, direction: 'down', length: 3 },
      { number: 3, direction: 'across', length: 3 },
    ])
  })
})

describe('parseClues', () => {
  it('should join wrapped lines and keep enumerations', () => {
    const [clue] = parseClues([['Across', '1 Well established, like person at', 'front of the queue (4-8)']])
    expect(clue).toMatchObject({
      number: 1,
      direction: 'across',
      text: 'Well established, like person at front of the queue (4-8)',
      enumerations: [{ value: '4-8', length: 12 }],
    })
  })

  it('should treat a line starting with a lower number as a continuation', () => {
    const clues = parseClues([['ACROSS', '9 What a fisherman takes', '3 home? (3,8)', '11 Card game (5)']])
    expect(clues.map(c => [c.number, c.text])).toEqual([
      [9, 'What a fisherman takes 3 home? (3,8)'],
      [11, 'Card game (5)'],
    ])
  })

  it('should read a clue on the same line as its header', () => {
    const clues = parseClues([['Down 4 A masterpiece written up (6)']])
    expect(clues).toMatchObject([{ number: 4, direction: 'down', text: 'A masterpiece written up (6)' }])
  })

  it('should start the down clues where numbering restarts without a header', () => {
    const clues = parseClues([['ACROSS', '1 Soothing end to the day', '8 Loser of a war', '15 Bomb classification', '1 Elevating entertainment', '2 Welcome sign']])
    expect(clues.map(c => `${c.number}${c.direction[0]}`)).toEqual(['1a', '8a', '15a', '1d', '2d'])
  })

  it('should start the down clues at the first down entry in the grid', () => {
    const slots: Slot[] = [
      { number: 1, direction: 'across', length: 5 },
      { number: 2, direction: 'down', length: 5 },
      { number: 8, direction: 'across', length: 5 },
    ]
    const clues = parseClues([['ACROSS', '1 Soothing end', '8 Loser of', '1 war', '2 Elevating entertainment']], slots)
    expect(clues.map(c => [`${c.number}${c.direction[0]}`, c.text])).toEqual([
      ['1a', 'Soothing end'],
      ['8a', 'Loser of 1 war'],
      ['2d', 'Elevating entertainment'],
    ])
  })

  it('should ignore text before the first header', () => {
    expect(parseClues([['12 Saturday Stumper', 'Across', '1 Skirt']])).toMatchObject([{ number: 1, text: 'Skirt' }])
  })

  it('should combine bounding boxes across wrapped lines when given OCR lines', () => {
    const [clue] = parseClues([[
      { text: 'Across', bbox: { x0: 10, y0: 0, x1: 80, y1: 20 } },
      { text: '1 First line', bbox: { x0: 10, y0: 30, x1: 200, y1: 50 } },
      { text: 'second line (5)', bbox: { x0: 25, y0: 55, x1: 240, y1: 75 } },
    ]])
    expect(clue?.bbox).toEqual({ x0: 10, y0: 30, x1: 240, y1: 75 })
  })
})

describe('joinHangingNumbers', () => {
  const line = (text: string, x0: number, y0: number): OcrLine => ({ text, bbox: { x0, y0, x1: x0 + 20, y1: y0 + 20 } })

  it('should prefix each number to the text level with it and combine their boxes', () => {
    const lines = [line('1', 0, 0), line('4', 0, 40), line('Country blokes (7)', 30, 2), line('Local doctor (3)', 30, 41)]
    expect(joinHangingNumbers(lines)).toEqual([
      { text: '1 Country blokes (7)', bbox: { x0: 0, y0: 0, x1: 50, y1: 22 } },
      { text: '4 Local doctor (3)', bbox: { x0: 0, y0: 40, x1: 50, y1: 61 } },
    ])
  })
})

describe('resolveClue', () => {
  const slots: Slot[] = [{ number: 3, direction: 'down', length: 15 }, { number: 5, direction: 'across', length: 4 }]
  const resolve = (line: string) => resolveClue(parseClues([['Down', line]])[0]!, slots)

  it('should accept an enumeration matching the slot', () => {
    expect(resolve('3 Going to the country (7,8)')).toMatchObject({ verdict: 'ok', text: 'Going to the country (7,8)' })
  })

  it('should accept an enumeration whose separator OCR dropped', () => {
    expect(resolve('3 Going to the country (78)')).toMatchObject({ verdict: 'ok', text: 'Going to the country (78)' })
  })

  it('should choose the enumeration that fits and cut trailing noise', () => {
    expect(resolve('3 Pick (5) or (15) 7 Next')).toMatchObject({ verdict: 'ok', text: 'Pick (5) or (15)' })
  })

  it('should flag mismatches and missing slots', () => {
    expect(resolve('3 Too short (6)').verdict).toBe('length-mismatch')
    expect(resolve('3 No enumeration').verdict).toBe('no-enumeration')
    expect(resolve('9 Nowhere (4)').verdict).toBe('no-slot')
    expect(resolveClue(parseClues([['Down', '9 Nowhere (4)']])[0]!, null).verdict).toBe('unchecked')
  })

  it('should close an enumeration cut off at the end', () => {
    expect(resolve('3 Going to the country (7,8').text).toBe('Going to the country (7,8)')
  })
})

describe('readClues', () => {
  const page = { left: 0, top: 0, width: 100, height: 100 }
  const slots: Slot[] = [{ number: 1, direction: 'across', length: 5 }, { number: 1, direction: 'down', length: 4 }]
  const lines = (...texts: string[]) => texts.map((text, k): OcrLine => ({ text, bbox: { x0: 0, y0: k * 20, x1: 50, y1: k * 20 + 10 } }))

  async function run(readings: OcrLine[][]) {
    const variants: string[] = []
    const progress: number[] = []
    let call = 0
    const result = await readClues({
      slots,
      partitions: { page: [page], columns: [page], bands: [page] },
      page: async (variant) => {
        variants.push(variant)
        return new Uint8Array()
      },
      recognise: async () => readings[Math.min(call++, readings.length - 1)]!,
      onRegion: ({ pass }) => progress.push(pass),
    })
    return { ...result, variants, progress }
  }

  it('should stop once every slot has a confirmed clue', async () => {
    const result = await run([lines('Across', '1 First (5)', 'Down', '1 Second (4)')])
    expect(result).toMatchObject({ passes: 1, variants: ['plain'], progress: [1] })
    expect(result.clues.map(c => c.verdict)).toEqual(['ok', 'ok'])
  })

  it('should stop once every slot has a clue in an unenumerated puzzle', async () => {
    const result = await run([lines('Across', '1 First', 'Down', '1 Second')])
    expect(result).toMatchObject({ passes: 1 })
  })

  it('should keep reading until a pass confirms the missing clue', async () => {
    const result = await run([
      lines('Across', '1 First (5)', 'Down', '1 Garbled (7)'),
      lines('Across', '1 First (5)', 'Down', '1 Garbled (7)'),
      lines('Across', '1 Frist (5)', 'Down', '1 Second (4)'),
    ])
    expect(result).toMatchObject({ passes: 3, variants: ['plain', 'flat'], progress: [1, 2, 3] })
    expect(result.clues.map(c => c.text)).toEqual(['First (5)', 'Second (4)'])
  })

  it('should report each region before reading it', async () => {
    const left = { left: 0, top: 0, width: 50, height: 100 }
    const right = { left: 50, top: 0, width: 50, height: 100 }
    const regions: unknown[] = []
    await readClues({
      slots,
      partitions: { columns: [left, right] },
      page: async () => new Uint8Array(),
      recognise: async (_, rectangle) => rectangle === left ? lines('Across', '1 First (5)', 'Down', '1 Second (4)') : [],
      onRegion: region => regions.push(region),
    })
    expect(regions).toEqual([
      { pass: 1, passes: 2, variant: 'plain', rectangles: [left, right], index: 0 },
      { pass: 1, passes: 2, variant: 'plain', rectangles: [left, right], index: 1 },
    ])
  })

  it('should keep the bounding box from the winning OCR reading', async () => {
    const firstBox = { x0: 10, y0: 30, x1: 180, y1: 50 }
    const winningBox = { x0: 210, y0: 300, x1: 480, y1: 330 }
    const result = await run([
      [
        { text: 'Across', bbox: firstBox },
        { text: '1 Garbled (7)', bbox: firstBox },
        { text: 'Down', bbox: firstBox },
        { text: '1 Second (4)', bbox: firstBox },
      ],
      [
        { text: 'Across', bbox: winningBox },
        { text: '1 First (5)', bbox: winningBox },
      ],
    ])
    expect(result.clues.find(c => c.direction === 'across')).toMatchObject({
      number: 1,
      text: 'First (5)',
      verdict: 'ok',
      source: 'plain/columns',
      bbox: winningBox,
    })
  })
})

describe('toOcrLines', () => {
  const bbox = { x0: 0, y0: 0, x1: 100, y1: 20 }
  const blocks = [{
    paragraphs: [{
      lines: [
        { words: [{ text: '1', confidence: 95 }, { text: 'goller', confidence: 40 }], bbox },
        { words: [{ text: '  ', confidence: 95 }], bbox },
      ],
    }],
  }]

  it('should join words, drop blank lines and correct misreads with a dictionary', () => {
    expect(toOcrLines(blocks, new Set(['golfer']))).toEqual([{ text: '1 golfer', bbox }])
    expect(toOcrLines(blocks)).toEqual([{ text: '1 goller', bbox }])
    expect(toOcrLines(null)).toEqual([])
  })
})

describe('mergeReadings', () => {
  it('should keep the reading that validates best', () => {
    const slots: Slot[] = [{ number: 1, direction: 'across', length: 5 }]
    const merged = mergeReadings([
      { source: 'first', clues: parseClues([['Across', '1 Garbled (6)']]) },
      { source: 'second', clues: parseClues([['Across', '1 Correct (5)']]) },
      { source: 'third', clues: parseClues([['Across', '1 Also fine (5)']]) },
    ], slots)
    expect(merged).toMatchObject([{ text: 'Correct (5)', source: 'second', verdict: 'ok' }])
  })
})

describe('usableClues', () => {
  const slots: Slot[] = Array.from({ length: 10 }, (_, k) => ({ number: k + 1, direction: 'across', length: 5 }))
  const read = (texts: string[]) => mergeReadings([{ source: 'page', clues: parseClues([['Across', ...texts]]) }], slots)

  it('should keep the clues when enough entries are confirmed', () => {
    const clues = read(['1 One (5)', '2 Two (5)', '3 Three (5)', '4 Garbled (9)'])
    expect(usableClues(clues, slots)).toBe(clues)
  })

  it('should drop every clue when too few entries are confirmed', () => {
    const clues = read(['1 One (5)', '2 Two (5)', '3 Garbled (9)', '4 Noise', '5 More noise (2)'])
    expect(usableClues(clues, slots)).toEqual([])
  })

  it('should not count unenumerated noise as confirmed when some clues are enumerated', () => {
    const clues = read(['1 One (5)', '2 Two (5)', '3 Noise', '4 Noise', '5 Noise', '6 Noise', '7 Noise'])
    expect(usableClues(clues, slots)).toEqual([])
  })

  it('should count unenumerated clues as confirmed in an unenumerated puzzle', () => {
    expect(usableClues(read(['1 One', '2 Two', '3 Three']), slots)).toHaveLength(3)
  })

  it('should drop clues when there is no grid to check them against', () => {
    expect(usableClues(read(['1 One (5)']), [])).toEqual([])
  })
})
