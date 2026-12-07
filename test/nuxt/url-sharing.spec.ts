import { describe, it, expect, vi } from 'vitest'
import type { Grid, Clue } from '#shared/types/grid'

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

    const clues: Clue[] = []

    // Encode the data
    const encoded = encodeCrosswordData(grid, clues)

    // Make sure we got a non-empty string
    expect(encoded).toBeTruthy()
    expect(typeof encoded).toBe('string')

    // Decode the data back
    const decoded = decodeCrosswordData(encoded)
    expect(decoded).toMatchObject({ grid, clues })
  })

  it('round-trips clues with characters outside Latin-1', () => {
    const grid: Grid = [[{ row: 0, col: 0, isBlack: false }]]
    const clues: Clue[] = [{ number: 1, direction: 'across', text: '“I mean, obviously!” – Bard’s café (4)' }]

    expect(decodeCrosswordData(encodeCrosswordData(grid, clues))?.clues).toStrictEqual(clues)
  })

  it('decodes links encoded as Latin-1', () => {
    const { pattern } = compressGrid([[{ isBlack: false }]])
    const encoded = btoa(JSON.stringify([[pattern, 1], [1, 'Café (4)', 'a']]))

    expect(decodeCrosswordData(encoded)?.clues).toStrictEqual([{ number: 1, direction: 'across', text: 'Café (4)' }])
  })

  it('handles edge cases gracefully', () => {
    // Empty grid and no clues
    const emptyGrid: Grid = []
    const noClues: Clue[] = []

    const encoded = encodeCrosswordData(emptyGrid, noClues)
    expect(encoded).toBeTruthy() // Should still return a valid string

    const decoded = decodeCrosswordData(encoded)
    expect(decoded).not.toBeNull()
    expect(decoded?.grid).toStrictEqual([])
    expect(decoded?.clues).toStrictEqual([])
  })

  it('decoding returns null for invalid input', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // Invalid base64 string
    expect(decodeCrosswordData('not-valid-base64!')).toBeNull()

    // Valid base64 but invalid JSON
    const invalidJson = btoa('not valid json')
    expect(decodeCrosswordData(invalidJson)).toBeNull()

    // Valid JSON but wrong structure
    const wrongStructure = btoa(JSON.stringify({ foo: 'bar' }))
    expect(decodeCrosswordData(wrongStructure)).toBeNull()
    vi.restoreAllMocks()
  })
})
