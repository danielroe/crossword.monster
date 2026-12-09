import { describe, it, expect, vi } from 'vitest'
import type { Grid, Clue } from '#shared/types/grid'

/** A grid built from rows of `.` (white) and `#` (black). */
function patternGrid(rows: string[]): Grid {
  return rows.map((row, r) => [...row].map((cell, c) => ({ row: r, col: c, isBlack: cell === '#' })))
}

function shape(grid: Grid): string[] {
  return grid.map(row => row.map(cell => (cell.isBlack ? '#' : '.')).join(''))
}

function roundTrip(grid: Grid, clues: Clue[]) {
  const decoded = decodeCrosswordData(encodeCrosswordData(grid, clues))
  expect(decoded).not.toBeNull()
  expect(shape(decoded!.grid)).toStrictEqual(shape(grid))
  expect(decoded!.clues).toStrictEqual(clues)
  return decoded!
}

describe('encodeCrosswordData and decodeCrosswordData', () => {
  it('encode and decode crossword data correctly', () => {
    /**
     * visual representation:
     *   | | | | | |
     *   | |x| |x| |
     *   | | | |x| |
     *   | |x| | | |
     */
    const grid: Grid = [
      [
        { row: 0, col: 0, isBlack: false, number: 1 },
        { row: 0, col: 1, isBlack: false },
        { row: 0, col: 2, isBlack: false, number: 2 },
        { row: 0, col: 3, isBlack: false },
        { row: 0, col: 4, isBlack: false, number: 3 },
      ],
      [
        { row: 1, col: 0, isBlack: false },
        { row: 1, col: 1, isBlack: true },
        { row: 1, col: 2, isBlack: false },
        { row: 1, col: 3, isBlack: true },
        { row: 1, col: 4, isBlack: false },
      ],
      [
        { row: 2, col: 0, isBlack: false, number: 4 },
        { row: 2, col: 1, isBlack: false },
        { row: 2, col: 2, isBlack: false },
        { row: 2, col: 3, isBlack: true },
        { row: 2, col: 4, isBlack: false },
      ],
      [
        { row: 3, col: 0, isBlack: false },
        { row: 3, col: 1, isBlack: true },
        { row: 3, col: 2, isBlack: false, number: 5 },
        { row: 3, col: 3, isBlack: false },
        { row: 3, col: 4, isBlack: false },
      ],
    ]

    const encoded = encodeCrosswordData(grid, [])
    expect(encoded).toBeTruthy()
    expect(typeof encoded).toBe('string')
    expect(decodeCrosswordData(encoded)).toMatchObject({ grid, clues: [] })
  })

  it('round-trips clues with characters outside Latin-1', () => {
    const grid: Grid = [[{ row: 0, col: 0, isBlack: false }]]
    const clues: Clue[] = [{ number: 1, direction: 'across', text: '“I mean, obviously!” – Bard’s café (4)' }]

    expect(decodeCrosswordData(encodeCrosswordData(grid, clues))?.clues).toStrictEqual(clues)
  })

  it('round-trips text with astral characters and newlines', () => {
    const grid = patternGrid(['...', '...', '...'])
    const clues: Clue[] = [
      { number: 1, direction: 'across', text: '🧩 puzzle piece (7)' },
      { number: 1, direction: 'down', text: 'Two\nlines of clue text (3)' },
      { number: 2, direction: 'down', text: '' },
    ]

    roundTrip(grid, clues)
  })

  it('round-trips a non-square grid', () => {
    roundTrip(patternGrid(['.#...', '.....', '...#.']), [
      { number: 1, direction: 'across', text: 'Across (5)' },
      { number: 2, direction: 'down', text: 'Down (3)' },
    ])
  })

  it('round-trips clue numbers that jump, repeat or go backwards', () => {
    roundTrip(patternGrid(['.....', '.....']), [
      { number: 17, direction: 'down', text: 'Seventeen (5)' },
      { number: 3, direction: 'down', text: 'Three (5)' },
      { number: 3, direction: 'across', text: 'Three again (5)' },
      { number: 1, direction: 'across', text: 'One (5)' },
      { number: 200, direction: 'across', text: 'Two hundred (5)' },
    ])
  })

  it('round-trips more clues than the short clue-count code covers', () => {
    const grid = patternGrid(['.....', '.....', '.....'])
    const clues: Clue[] = Array.from({ length: 160 }, (_, index) => ({
      number: index + 1,
      direction: index % 2 ? 'down' : 'across' as const,
      text: `Clue ${index + 1} (5)`,
    }))

    roundTrip(grid, clues)
  })

  it('round-trips a large grid and long clue text', () => {
    const rows = Array.from({ length: 35 }, (_, r) => Array.from({ length: 35 }, (_, c) => (r % 2 && c % 3 === 1 ? '#' : '.')).join(''))
    roundTrip(patternGrid(rows), [
      { number: 1, direction: 'across', text: `${'word '.repeat(80)}(35)` },
    ])
  })

  it('round-trips a grid with every cell black', () => {
    roundTrip(patternGrid(['###', '###']), [])
  })

  it('refuses to share a grid past the dimension field', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(encodeCrosswordData(patternGrid(Array.from({ length: 64 }, () => '.')), [])).toBe('')
    vi.restoreAllMocks()
  })

  it('writes a fragment-safe payload without padding', () => {
    const encoded = encodeCrosswordData(patternGrid(['...', '.#.', '...']), [
      { number: 1, direction: 'across', text: 'Feline pet (3)' },
      { number: 1, direction: 'down', text: 'Road vehicle (3)' },
    ])

    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(encoded[0]).toMatch(/[I-P]/)
  })

  it('encodes the documented example payload', () => {
    const grid = patternGrid(['...', '.#.', '...'])
    const clues: Clue[] = [
      { number: 1, direction: 'across', text: 'Feline pet (3)' },
      { number: 1, direction: 'down', text: 'Road vehicle (3)' },
      { number: 2, direction: 'down', text: 'Unit of weight (3)' },
      { number: 3, direction: 'across', text: 'Move quickly on foot (3)' },
    ]

    expect(encodeCrosswordData(grid, clues)).toBe('OHzECABzS83JzEtVKEgtUdAw1mRgCMpPTFEoS83ITM5JhYiE5mWWKOSnKZSnZqZnQFX55pelKhSWZiZn51Qq5OcppOXng2UA')
  })

  it('round-trips randomly generated puzzles', () => {
    let seed = 42
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31
      return seed / 2 ** 31
    }
    const alphabet = [...'abcdefgh ijklmnop qrstuvwxyz (0123456789) ,.!?“”🧩\u0000']

    for (let attempt = 0; attempt < 60; attempt++) {
      const rows = 1 + Math.floor(random() * 20)
      const cols = 1 + Math.floor(random() * 20)
      const grid = patternGrid(Array.from({ length: rows }, () => Array.from({ length: cols }, () => (random() < 0.25 ? '#' : '.')).join('')))
      const clues: Clue[] = Array.from({ length: Math.floor(random() * 30) }, (_, index) => ({
        number: index + 1,
        direction: random() < 0.5 ? 'across' : 'down',
        text: Array.from({ length: Math.floor(random() * 90) }, () => alphabet[Math.floor(random() * alphabet.length)]).join(''),
      }))
      roundTrip(grid, clues)
    }
  })

  it('round-trips clue text containing the separator byte', () => {
    roundTrip(patternGrid(['...', '...']), [
      { number: 1, direction: 'across', text: 'zero\u0000inside (6)' },
      { number: 2, direction: 'across', text: '\u0000' },
      { number: 3, direction: 'down', text: '' },
      { number: 4, direction: 'down', text: 'ends with one\u0000' },
    ])
  })

  it('handles edge cases gracefully', () => {
    const encoded = encodeCrosswordData([], [])
    expect(encoded).toBeTruthy()

    const decoded = decodeCrosswordData(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded?.grid).toStrictEqual([])
    expect(decoded?.clues).toStrictEqual([])
  })

  it('decoding returns null for invalid input', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(decodeCrosswordData('not-valid-base64!')).toBeNull()
    expect(decodeCrosswordData('AAAAAAAA')).toBeNull()

    const truncated = encodeCrosswordData(patternGrid(['.....', '.....']), [
      { number: 1, direction: 'across', text: 'Long enough clue text (5)' },
    ])
    expect(decodeCrosswordData(truncated.slice(0, 8))).toBeNull()
    expect(decodeCrosswordData(truncated.slice(0, -4))).toBeNull()
    vi.restoreAllMocks()
  })
})
