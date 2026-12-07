import { describe, expect, it } from 'vitest'
import type { Clue } from '#shared/types/grid'
import { recheckClues } from '../../app/utils/clue-check'
import { assignCellNumbers } from '../../app/utils/grid-utils'

function createGrid(pattern: string[]) {
  return assignCellNumbers(pattern.map((line, row) => [...line].map((char, col) => ({ row, col, isBlack: char === '#' }))))
}

describe('recheckClues', () => {
  it('should clear the flag once the enumeration fits the entry', () => {
    const clues: Clue[] = [{ number: 1, direction: 'across', text: 'Whole row (2,2)', uncertain: true }]
    expect(recheckClues(createGrid(['....', '#..#']), clues)).toEqual([{ number: 1, direction: 'across', text: 'Whole row (2,2)' }])
  })

  it('should flag a clue whose enumeration no longer fits', () => {
    const clues: Clue[] = [{ number: 1, direction: 'across', text: 'Whole row (4)' }]
    expect(recheckClues(createGrid(['...#', '#..#']), clues)[0]!.uncertain).toBe(true)
  })

  it('should flag a clue with no entry in the grid', () => {
    const clues: Clue[] = [{ number: 2, direction: 'across', text: 'Gone (3)' }]
    expect(recheckClues(createGrid(['...', '...']), clues)[0]!.uncertain).toBe(true)
  })

  it('should keep the flag on clues without an enumeration', () => {
    const clues: Clue[] = [
      { number: 1, direction: 'across', text: 'Doubtful', uncertain: true },
      { number: 1, direction: 'down', text: 'Fine' },
    ]
    expect(recheckClues(createGrid(['...', '...']), clues).map(clue => !!clue.uncertain)).toEqual([true, false])
  })
})
