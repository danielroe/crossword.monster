import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Clue, Grid } from '#shared/types/grid'

function createGrid(pattern: string[]): Grid {
  return assignCellNumbers(pattern.map((line, row) => [...line].map((char, col) => ({ row, col, isBlack: char === '#' }))))
}

function setCellValue(grid: Grid, row: number, col: number, value: string): void {
  const cell = grid[row]?.[col]
  if (!cell) throw new Error(`Expected cell at (${row}, ${col})`)
  cell.value = value
}

const samplePattern = [
  '...',
  '.#.',
  '...',
]

const cluesA: Clue[] = [
  { number: 1, direction: 'across', text: 'Top row (3)' },
  { number: 1, direction: 'down', text: 'Left column (3)' },
  { number: 2, direction: 'down', text: 'Right column (3)' },
  { number: 3, direction: 'across', text: 'Bottom row (3)' },
]

const cluesB: Clue[] = [
  { number: 1, direction: 'across', text: 'Feline pet (3)' },
  { number: 1, direction: 'down', text: 'Vehicle (3)' },
  { number: 2, direction: 'down', text: 'Hot drink (3)' },
  { number: 3, direction: 'across', text: 'Floor mat (3)' },
]

describe('grid-storage', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('produces distinct short keys for puzzles with the same grid and different clues', () => {
    const grid = createGrid(samplePattern)
    const keyA = generateGridHash(grid, cluesA)
    const keyB = generateGridHash(grid, cluesB)

    expect(keyA).not.toBe(keyB)
    expect(keyA).toMatch(/^puzzle_[0-9a-f]{16}$/)
    expect(keyB).toMatch(/^puzzle_[0-9a-f]{16}$/)
  })

  it('produces the same key regardless of filled cell values or clue ordering', () => {
    const emptyGrid = createGrid(samplePattern)
    const filledGrid = createGrid(samplePattern)
    setCellValue(filledGrid, 0, 0, 'C')
    setCellValue(filledGrid, 0, 1, 'A')
    setCellValue(filledGrid, 0, 2, 'T')

    const reorderedClues = [...cluesA].reverse()

    expect(generateGridHash(filledGrid, cluesA)).toBe(generateGridHash(emptyGrid, cluesA))
    expect(generateGridHash(emptyGrid, reorderedClues)).toBe(generateGridHash(emptyGrid, cluesA))
  })

  it.each(['pattern', 'number', 'direction'] as const)('isolates progress when only %s differs', (field) => {
    const original = createGrid(samplePattern)
    setCellValue(original, 0, 0, 'C')
    saveGridProgress(original, cluesA)

    const candidate = createGrid(field === 'pattern' ? ['...', '..#', '...'] : samplePattern)
    const candidateClues = cluesA.map((clue, index): Clue => {
      if (index !== 0) return { ...clue }
      if (field === 'number') return { ...clue, number: 99 }
      if (field === 'direction') return { ...clue, direction: 'down' }
      return { ...clue }
    })

    expect(loadGridProgress(createGrid(samplePattern), cluesA)[0]?.[0]?.value).toBe('C')
    expect(hasSavedProgress(candidate, candidateClues)).toBe(false)
    expect(loadGridProgress(candidate, candidateClues)[0]?.[0]?.value).toBeUndefined()
  })

  it('isolates saved progress between puzzles with the same grid shape', () => {
    const gridA = createGrid(samplePattern)
    setCellValue(gridA, 0, 0, 'C')
    setCellValue(gridA, 0, 1, 'A')
    setCellValue(gridA, 0, 2, 'T')

    saveGridProgress(gridA, cluesA)

    expect(hasSavedProgress(createGrid(samplePattern), cluesA)).toBe(true)
    expect(hasSavedProgress(createGrid(samplePattern), cluesB)).toBe(false)

    const loadedA = loadGridProgress(createGrid(samplePattern), cluesA)
    expect(loadedA[0]?.map(cell => cell.value)).toEqual(['C', 'A', 'T'])

    const loadedB = loadGridProgress(createGrid(samplePattern), cluesB)
    expect(loadedB[0]?.map(cell => cell.value)).toEqual([undefined, undefined, undefined])
  })

  it('clears progress only for the matching puzzle', () => {
    const gridA = createGrid(samplePattern)
    setCellValue(gridA, 0, 0, 'C')
    saveGridProgress(gridA, cluesA)

    const gridB = createGrid(samplePattern)
    setCellValue(gridB, 0, 0, 'D')
    saveGridProgress(gridB, cluesB)

    clearGridProgress(createGrid(samplePattern), cluesA)

    expect(hasSavedProgress(createGrid(samplePattern), cluesA)).toBe(false)
    expect(hasSavedProgress(createGrid(samplePattern), cluesB)).toBe(true)
    expect(loadGridProgress(createGrid(samplePattern), cluesB)[0]?.[0]?.value).toBe('D')
  })

  it('ignores legacy pattern-only keys', () => {
    const grid = createGrid(samplePattern)
    const { rows, cols, pattern } = compressGrid(grid)
    localStorage.setItem(`grid_${rows}_${cols}_${pattern}`, JSON.stringify({ '0-0': 'Z' }))

    expect(hasSavedProgress(grid, cluesA)).toBe(false)
    expect(loadGridProgress(grid, cluesA)[0]?.[0]?.value).toBeUndefined()
  })

  it('reports no saved progress when storage reads are denied', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage access denied', 'SecurityError')
    })
    try {
      expect(hasSavedProgress(createGrid(samplePattern), cluesA)).toBe(false)
    }
    finally {
      getItem.mockRestore()
    }
  })
})
