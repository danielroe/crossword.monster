import { compressGrid } from './grid-utils'
import type { Cell } from '#shared/types/grid'

/**
 * Generates a unique hash for a grid to use as a localStorage key
 * Based on the grid's structure (black/white cells pattern)
 */
export function generateGridHash(grid: Cell[][]): string {
  // Use the compressed grid pattern as a hash
  // This will produce the same hash for grids with the same black/white pattern
  const { rows, cols, pattern } = compressGrid(grid)
  return `grid_${rows}_${cols}_${pattern}`
}

/**
 * Saves the current grid progress to localStorage
 * @param grid The current grid state with user values
 * @returns The key used to store the grid
 */
export function saveGridProgress(grid: Cell[][]): string {
  // Don't save if localStorage is not available (SSR)
  if (typeof localStorage === 'undefined') return ''

  // Generate a unique key for this grid
  const key = generateGridHash(grid)

  // Extract just the values from the grid (sparse array)
  const savedData: Record<string, string> = {}

  grid.forEach((row, rowIndex) => {
    row.forEach((cell, colIndex) => {
      // Only save non-black cells with values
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
 * Loads grid progress from localStorage and applies it to the grid
 * @param grid The grid to load progress into
 * @returns A new grid with the loaded values
 */
export function loadGridProgress(grid: Cell[][]): Cell[][] {
  // Don't load if localStorage is not available (SSR)
  if (typeof localStorage === 'undefined') return grid

  // Generate the key for this grid
  const key = generateGridHash(grid)

  try {
    const savedDataString = localStorage.getItem(key)
    if (!savedDataString) return grid

    const savedData: Record<string, string> = JSON.parse(savedDataString)

    // Create a new grid with the loaded values
    return grid.map((row, rowIndex) => {
      return row.map((cell, colIndex) => {
        const cellKey = `${rowIndex}-${colIndex}`

        // If cell has a saved value, apply it
        if (!cell.isBlack && savedData[cellKey]) {
          return {
            ...cell,
            value: savedData[cellKey],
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
 * Clears the stored progress for a specific grid
 * @param grid The grid to clear progress for
 */
export function clearGridProgress(grid: Cell[][]): void {
  // Don't attempt to clear if localStorage is not available
  if (typeof localStorage === 'undefined') return

  const key = generateGridHash(grid)

  try {
    localStorage.removeItem(key)
  }
  catch (e) {
    console.error('Failed to clear grid progress:', e)
  }
}

/**
 * Determines if there is saved progress for a grid
 * @param grid The grid to check for saved progress
 * @returns True if there is saved progress, false otherwise
 */
export function hasSavedProgress(grid: Cell[][]): boolean {
  if (typeof localStorage === 'undefined') return false

  const key = generateGridHash(grid)
  return !!localStorage.getItem(key)
}
