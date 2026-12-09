import { describe, expect, it } from 'vitest'
import type { Clue } from '#shared/types/grid'
import { recheckClues, reconcileClues } from '../../app/utils/clue-check'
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

describe('reconcileClues', () => {
  it('should claim matching unclaimed clues and move orphaned clues to unclaimed', () => {
    const grid = createGrid(['...', '.#.', '...'])
    const clues: Clue[] = [
      { number: 1, direction: 'across', text: 'Top row (3)' },
      { number: 9, direction: 'across', text: 'Vanished slot (5)', uncertain: true },
    ]
    const unclaimed: Clue[] = [
      { number: 3, direction: 'across', text: 'Bottom row (3)' },
      { number: 12, direction: 'down', text: 'Still nowhere (4)' },
    ]

    const result = reconcileClues(grid, clues, unclaimed)
    expect(result.clues).toEqual([
      { number: 1, direction: 'across', text: 'Top row (3)' },
      { number: 3, direction: 'across', text: 'Bottom row (3)' },
    ])
    expect(result.unclaimed).toEqual([
      { number: 9, direction: 'across', text: 'Vanished slot (5)' },
      { number: 12, direction: 'down', text: 'Still nowhere (4)' },
    ])
  })

  it('should flag reclaimed clues whose enumeration does not fit the slot', () => {
    const grid = createGrid(['...', '.#.', '...'])
    const result = reconcileClues(grid, [], [{ number: 3, direction: 'across', text: 'Too long (5)' }])
    expect(result.clues).toEqual([{ number: 3, direction: 'across', text: 'Too long (5)', uncertain: true }])
    expect(result.unclaimed).toEqual([])
  })
})
