import type { Cell, Clue } from '#shared/types/grid'

interface ShareableCrossword {
  grid: Cell[][]
  clues: Clue[]
}

type EncodedGrid = [pattern: string, rows: number, cols?: number]
type EncodedClue = [number: number, text: string, direction: 'a' | 'd' /* across or down */]

export type EncodedCrosswordData = [EncodedGrid, ...EncodedClue[]]

/**
 * Encodes crossword grid structure and clues into a minimal base64 string for URL sharing
 * Excludes the current solution state to keep URLs compact
 */
export function encodeCrosswordData(grid: Cell[][], clues: Clue[]): string {
  try {
    // Compress the grid using bit-packing
    const compressedGrid = compressGrid(grid)

    // For clues, store number, text and direction as single character
    const minimalClues = clues.map(clue => [
      clue.number,
      clue.text,
      (clue.direction === 'across' ? 'a' : 'd'),
    ] satisfies EncodedClue)

    // Create a more compact representation of the data
    const data: EncodedCrosswordData = [
      compressedGrid.cols === compressedGrid.rows
        ? [compressedGrid.pattern, compressedGrid.rows]
        : [compressedGrid.pattern, compressedGrid.rows, compressedGrid.cols],
      ...minimalClues,
    ]

    // Convert to JSON and encode
    const jsonData = JSON.stringify(data)
    return btoa(jsonData)
  }
  catch (error) {
    console.error('Error encoding crossword data:', error)
    return ''
  }
}

/**
 * Decodes a base64 string back into crossword grid and clues
 */
export function decodeCrosswordData(base64Data: string): ShareableCrossword | null {
  try {
    const jsonData = atob(base64Data)
    const data = JSON.parse(jsonData) as EncodedCrosswordData

    if (!Array.isArray(data)) {
      throw new Error('Invalid data format')
    }

    // Expand the compressed grid
    const [[pattern, rows, cols], ...encodedClues] = data
    const compressedGrid = {
      pattern,
      rows,
      cols: cols || rows,
    }

    const grid = expandGrid(compressedGrid)

    // Convert clues back to full objects
    const clues: Clue[] = encodedClues.map(([number, text, direction]) => ({
      number,
      text,
      direction: direction === 'a' ? 'across' : 'down',
    })) || []

    return { grid, clues }
  }
  catch (error) {
    console.error('Error decoding crossword data:', error)
    return null
  }
}

/**
 * Gets the current URL hash and decodes it if present
 */
export function getShareDataFromUrl(hash = useRoute().hash): ShareableCrossword | null {
  if (hash && hash.length > 1) {
    try {
      // Remove # prefix
      const encodedData = hash.substring(1)
      return decodeCrosswordData(encodedData)
    }
    catch (error) {
      console.error('Error getting data from URL:', error)
      return null
    }
  }

  return null
}

/**
 * Updates the URL hash with encoded crossword data
 */
export function updateUrlWithShareData(grid: Cell[][], clues: Clue[]): void {
  if (typeof window === 'undefined') return

  try {
    const encodedData = encodeCrosswordData(grid, clues)
    if (window.location.hash !== `#${encodedData}`) {
      window.location.hash = encodedData
    }
  }
  catch (error) {
    console.error('Error updating URL:', error)
  }
}
