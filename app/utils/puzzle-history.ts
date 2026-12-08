import type { Clue, Grid } from '#shared/types/grid'
import { clearGridProgress, loadGridProgress } from './grid-storage'
import { decodeCrosswordData, encodeCrosswordData } from './url-sharing'

const HISTORY_KEY = 'puzzle_history'
const HISTORY_LIMIT = 30

interface StoredPuzzle {
  /** The puzzle's share data, the same string that belongs in the URL hash. */
  data: string
  updatedAt: number
}

/** A puzzle the user has opened on this device, ready to show in history. */
export interface PuzzleHistoryEntry extends StoredPuzzle {
  /** The puzzle grid with the answers saved on this device applied to it. */
  grid: Grid
  rows: number
  cols: number
  filled: number
  total: number
}

function readHistory(): StoredPuzzle[] {
  if (typeof localStorage === 'undefined') return []

  try {
    const stored: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]')
    if (!Array.isArray(stored)) return []

    return stored.filter((entry): entry is StoredPuzzle => (
      typeof entry === 'object'
      && entry !== null
      && typeof (entry as StoredPuzzle).data === 'string'
      && (entry as StoredPuzzle).data.length > 0
      && typeof (entry as StoredPuzzle).updatedAt === 'number'
    ))
  }
  catch (e) {
    console.error('Failed to read puzzle history:', e)
    return []
  }
}

function writeHistory(entries: StoredPuzzle[]): void {
  if (typeof localStorage === 'undefined') return

  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries))
  }
  catch (e) {
    console.error('Failed to save puzzle history:', e)
  }
}

/**
 * Records a puzzle as the most recently opened one, moving an earlier entry for
 * the same puzzle to the top rather than adding a duplicate.
 */
export function recordPuzzleInHistory(grid: Grid, clues: Clue[]): void {
  if (typeof localStorage === 'undefined') return

  const data = encodeCrosswordData(grid, clues)
  if (!data) return

  const earlier = readHistory().filter(entry => entry.data !== data)
  writeHistory([{ data, updatedAt: Date.now() }, ...earlier].slice(0, HISTORY_LIMIT))
}

/**
 * Drops a puzzle from history. Any answers saved for it are left in place.
 */
export function forgetPuzzle(data: string): void {
  writeHistory(readHistory().filter(entry => entry.data !== data))
}

/**
 * Records a corrected puzzle in place of the version it replaces, so fixing a
 * grid updates its history entry instead of listing the puzzle twice.
 */
export function replacePuzzleInHistory(previous: { grid: Grid, clues: Clue[] }, next: { grid: Grid, clues: Clue[] }): void {
  const previousData = encodeCrosswordData(previous.grid, previous.clues)

  if (previousData !== encodeCrosswordData(next.grid, next.clues)) {
    forgetPuzzle(previousData)
    clearGridProgress(previous.grid, previous.clues)
  }

  recordPuzzleInHistory(next.grid, next.clues)
}

/**
 * Lists the puzzles in history, most recently opened first, each with the
 * answers saved for it so it can be previewed and reopened.
 */
export function loadPuzzleHistory(): PuzzleHistoryEntry[] {
  return readHistory()
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .flatMap((entry) => {
      const puzzle = decodeCrosswordData(entry.data)
      if (!puzzle?.grid.length) return []

      const grid = loadGridProgress(puzzle.grid, puzzle.clues)
      const playable = grid.flat().filter(cell => !cell.isBlack)

      return [{
        data: entry.data,
        updatedAt: entry.updatedAt,
        grid,
        rows: grid.length,
        cols: grid[0]?.length ?? 0,
        filled: playable.filter(cell => cell.value).length,
        total: playable.length,
      }]
    })
}
