import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Clue, Grid } from '#shared/types/grid'
import { forgetPuzzle, loadPuzzleHistory, recordPuzzleInHistory, replacePuzzleInHistory } from '~/utils/puzzle-history'

function createGrid(pattern: string[] = samplePattern): Grid {
  return assignCellNumbers(pattern.map((line, row) => [...line].map((char, col) => ({ row, col, isBlack: char === '#' }))))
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

const cluesB = cluesA.map((clue): Clue => ({ ...clue, text: clue.text.replace('row', 'line') }))

describe('puzzle-history', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('lists a puzzle with the letters saved for it', () => {
    const grid = createGrid()
    grid[0]![0]!.value = 'C'
    grid[0]![1]!.value = 'A'
    saveGridProgress(grid, cluesA)

    recordPuzzleInHistory(grid, cluesA)

    const [entry] = loadPuzzleHistory()
    expect(entry).toMatchObject({ rows: 3, cols: 3, filled: 2, total: 8 })
    expect(entry!.grid[0]!.map(cell => cell.value)).toEqual(['C', 'A', undefined])
    expect(entry!.grid[1]![1]!.isBlack).toBe(true)
  })

  it('keeps the most recently opened puzzle first without duplicating it', () => {
    vi.useFakeTimers()
    try {
      recordPuzzleInHistory(createGrid(), cluesA)
      const dataA = loadPuzzleHistory()[0]!.data
      vi.advanceTimersByTime(60_000)
      recordPuzzleInHistory(createGrid(), cluesB)
      const dataB = loadPuzzleHistory()[0]!.data
      vi.advanceTimersByTime(60_000)
      recordPuzzleInHistory(createGrid(), cluesA)

      expect(loadPuzzleHistory().map(entry => entry.data)).toEqual([dataA, dataB])
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('replaces the entry for a puzzle whose grid was corrected', () => {
    const original = createGrid()
    original[0]![0]!.value = 'C'
    saveGridProgress(original, cluesA)
    recordPuzzleInHistory(original, cluesA)

    const corrected = createGrid(['...', '..#', '...'])
    replacePuzzleInHistory({ grid: original, clues: cluesA }, { grid: corrected, clues: cluesA })

    const history = loadPuzzleHistory()
    expect(history).toHaveLength(1)
    expect(history[0]!.grid[1]![2]!.isBlack).toBe(true)
    expect(hasSavedProgress(original, cluesA)).toBe(false)
  })

  it('leaves saved answers alone when the grid does not change', () => {
    const grid = createGrid()
    grid[0]![0]!.value = 'C'
    saveGridProgress(grid, cluesA)
    recordPuzzleInHistory(grid, cluesA)

    replacePuzzleInHistory({ grid, clues: cluesA }, { grid: createGrid(), clues: cluesA })

    expect(loadPuzzleHistory()).toHaveLength(1)
    expect(loadPuzzleHistory()[0]!.filled).toBe(1)
  })

  it('drops one puzzle without touching the others', () => {
    recordPuzzleInHistory(createGrid(), cluesA)
    recordPuzzleInHistory(createGrid(), cluesB)
    const [first] = loadPuzzleHistory()

    forgetPuzzle(first!.data)

    const remaining = loadPuzzleHistory()
    expect(remaining).toHaveLength(1)
    expect(remaining[0]!.data).not.toBe(first!.data)
  })

  it('keeps only the most recent puzzles', () => {
    for (let index = 0; index < 35; index++) {
      recordPuzzleInHistory(createGrid(), [{ number: 1, direction: 'across', text: `Clue ${index}` }])
    }
    const oldest = loadPuzzleHistory().at(-1)!.data

    recordPuzzleInHistory(createGrid(), [{ number: 1, direction: 'across', text: 'Clue 35' }])

    const history = loadPuzzleHistory()
    expect(history).toHaveLength(30)
    expect(history.map(entry => entry.data)).not.toContain(oldest)
  })

  it('reports no history when storage holds something unexpected', () => {
    localStorage.setItem('puzzle_history', 'not json')
    expect(loadPuzzleHistory()).toEqual([])

    localStorage.setItem('puzzle_history', JSON.stringify({ puzzle: 'not a list' }))
    expect(loadPuzzleHistory()).toEqual([])
  })

  it('skips stored puzzles that cannot be decoded', () => {
    const decodeError = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      localStorage.setItem('puzzle_history', JSON.stringify([{ data: 'not a puzzle', updatedAt: Date.now() }]))
      expect(loadPuzzleHistory()).toEqual([])
    }
    finally {
      decodeError.mockRestore()
    }
  })

  it('does nothing when storage reads are denied', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage access denied', 'SecurityError')
    })
    try {
      expect(loadPuzzleHistory()).toEqual([])
      expect(() => recordPuzzleInHistory(createGrid(), cluesA)).not.toThrow()
    }
    finally {
      getItem.mockRestore()
    }
  })
})
