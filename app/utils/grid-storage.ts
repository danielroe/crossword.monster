import { compressGrid } from './grid-utils'
import type { Clue, Grid } from '#shared/types/grid'

function hashString(input: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')
}

/**
 * Generates a localStorage key for a puzzle from its grid pattern and clues.
 */
export function generateGridHash(grid: Grid, clues: Clue[]): string {
  const { rows, cols, pattern } = compressGrid(grid)
  const canonicalClues = clues
    .map(clue => [clue.direction === 'across' ? 'a' : 'd', clue.number, clue.text] as const)
    .sort((a, b) => {
      if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1
      if (a[1] !== b[1]) return a[1] - b[1]
      return a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0
    })
  const payload = JSON.stringify([rows, cols, pattern, canonicalClues])
  return `puzzle_${hashString(payload)}`
}

/**
 * Saves the current grid progress to localStorage.
 */
export function saveGridProgress(grid: Grid, clues: Clue[]): string {
  if (typeof localStorage === 'undefined') return ''

  const key = generateGridHash(grid, clues)
  const savedData: Record<string, string> = {}

  grid.forEach((row, rowIndex) => {
    row.forEach((cell, colIndex) => {
      if (!cell.isBlack && cell.value) {
        savedData[`${rowIndex}-${colIndex}`] = cell.value
      }
    })
  })

  try {
    localStorage.setItem(key, JSON.stringify(savedData))
  }
  catch (e) {
    console.error('Failed to save grid progress to localStorage:', e)
  }

  return key
}

/**
 * Loads grid progress from localStorage and applies it to the grid.
 */
export function loadGridProgress(grid: Grid, clues: Clue[]): Grid {
  if (typeof localStorage === 'undefined') return grid

  const key = generateGridHash(grid, clues)

  try {
    const savedDataString = localStorage.getItem(key)
    if (!savedDataString) return grid

    const savedData: Record<string, string> = JSON.parse(savedDataString)
    if (!savedData || typeof savedData !== 'object') return grid

    return grid.map((row, rowIndex) => {
      return row.map((cell, colIndex) => {
        const value = savedData[`${rowIndex}-${colIndex}`]

        if (!cell.isBlack && value) {
          return {
            ...cell,
            value,
          }
        }

        return cell
      })
    })
  }
  catch (e) {
    console.error('Failed to load grid progress from localStorage:', e)
    return grid
  }
}

/**
 * Clears the stored progress for a specific puzzle.
 */
export function clearGridProgress(grid: Grid, clues: Clue[]): void {
  if (typeof localStorage === 'undefined') return

  const key = generateGridHash(grid, clues)

  try {
    localStorage.removeItem(key)
  }
  catch (e) {
    console.error('Failed to clear grid progress:', e)
  }
}

/**
 * Determines if there is saved progress for a puzzle.
 */
export function hasSavedProgress(grid: Grid, clues: Clue[]): boolean {
  if (typeof localStorage === 'undefined') return false

  try {
    const key = generateGridHash(grid, clues)
    return !!localStorage.getItem(key)
  }
  catch {
    return false
  }
}
