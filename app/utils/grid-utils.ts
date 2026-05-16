import type { Cell, Grid } from '#shared/types/grid'

/**
 * Determines which cells in the grid should be numbered and assigns numbers
 * A cell is numbered if:
 * 1. It's not a black cell, AND
 * 2. It's either the leftmost cell in a row OR the cell to its left is a black cell, OR
 * 3. It's either the topmost cell in a column OR the cell above it is a black cell
 */
export function assignCellNumbers<T extends { isBlack?: boolean }>(source: T[][]): (T & { number?: number })[][] {
  let currentNumber = 1

  const cells: (T & { number?: number })[][] = []

  // Determine which cells need numbers (start of across or down words)
  for (let row = 0; row < source.length; row++) {
    const sourceRow = source[row]!
    cells[row] = []
    for (let col = 0; col < sourceRow.length; col++) {
      const cell: T & { number?: number } = { ...sourceRow[col]! }
      cells[row]![col] = cell

      // Skip black cells
      if (cell.isBlack) {
        continue
      }

      let startsAcrossWord = false
      let startsDownWord = false

      // A cell starts an across word if:
      // 1. It's the leftmost cell (col === 0) OR
      // 2. The cell to its left is black AND
      // 3. There's at least one white cell to its right (to form a word)
      if (col === 0 || sourceRow[col - 1]?.isBlack) {
        // Check if there's at least one white cell to the right to form a word
        if (col < sourceRow.length - 1 && !sourceRow[col + 1]?.isBlack) {
          startsAcrossWord = true
        }
      }

      // A cell starts a down word if:
      // 1. It's the topmost cell (row === 0) OR
      // 2. The cell above it is black AND
      // 3. There's at least one white cell below it (to form a word)
      if (row === 0 || source[row - 1]?.[col]?.isBlack) {
        // Check if there's at least one white cell below to form a word
        if (row < source.length - 1 && !source[row + 1]?.[col]?.isBlack) {
          startsDownWord = true
        }
      }

      // Only number the cell if it starts either an across or down word
      if (startsAcrossWord || startsDownWord) {
        cell.number = currentNumber++
      }
    }
  }

  return cells
}

// Represents the compressed format of the grid
export interface CompressedGridData {
  // Number of rows in the grid
  rows: number
  // Number of columns in the grid
  cols: number
  // Compressed representation of the grid (uses a more efficient encoding)
  pattern: string
}

/**
 * Compresses a grid into a minimal format for URL sharing
 * Returns a representation with rows, columns, and a compressed binary pattern
 */
export function compressGrid(grid: { isBlack: boolean }[][]): CompressedGridData {
  const rows = grid.length
  const cols = grid[0]?.length || 0

  if (rows === 0 || cols === 0) {
    return { rows, cols, pattern: '' }
  }

  // Convert the grid to a string of bits, where 1 = black cell and 0 = white cell
  let binaryString = ''
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      binaryString += grid[row]?.[col]?.isBlack ? '1' : '0'
    }
  }

  // Convert bits to a more compact base64 representation
  // Use a custom encoder that encodes 6 bits per character
  const pattern = encodeBinaryToCompact(binaryString)

  return { rows, cols, pattern }
}

/**
 * Encodes a binary string (0s and 1s) to a compact format
 * Takes 6 bits at a time and encodes to a single character
 */
function encodeBinaryToCompact(binary: string): string {
  // Pad the binary string to a multiple of 6 bits
  while (binary.length % 6 !== 0) {
    binary += '0'
  }

  let result = ''

  // Our custom charset (64 characters) - same as standard base64 but URL safe
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

  // Process 6 bits at a time (64 possible values)
  for (let i = 0; i < binary.length; i += 6) {
    const chunk = binary.substring(i, i + 6)

    // Convert binary chunk to decimal
    let value = 0
    for (let j = 0; j < chunk.length; j++) {
      if (chunk[j] === '1') {
        value += 1 << (5 - j)
      }
    }

    // Map the value (0-63) to a character in our charset
    result += charset[value]
  }

  return result
}

/**
 * Decodes a compact string back to binary
 */
function decodeCompactToBinary(encoded: string): string {
  // Our custom charset (64 characters) - same as standard base64 but URL safe
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

  let binary = ''

  for (let i = 0; i < encoded.length; i++) {
    // Find the index of this character in the charset
    const index = charset.indexOf(encoded[i]!)

    if (index === -1) {
      throw new Error(`Invalid character in encoded string: ${encoded[i]}`)
    }

    // Convert to 6-bit binary string, padded with leading zeros
    let bits = index.toString(2)
    while (bits.length < 6) {
      bits = '0' + bits
    }

    binary += bits
  }

  return binary
}

/**
 * Expands a compressed grid back to a full grid structure
 */
export function expandGrid(compressedGrid: CompressedGridData): Grid {
  const { rows, cols, pattern } = compressedGrid

  if (rows === 0 || cols === 0) {
    return []
  }

  // Decode the pattern string to binary
  const binary = decodeCompactToBinary(pattern)

  // First create a grid with just the isBlack property
  const gridWithoutNumbers: { isBlack: boolean }[][] = []

  for (let row = 0; row < rows; row++) {
    const gridRow: { isBlack: boolean }[] = []

    for (let col = 0; col < cols; col++) {
      const index = row * cols + col
      // If we run out of bits, assume white cells
      const isBlack = index < binary.length ? binary[index] === '1' : false

      gridRow.push({ isBlack })
    }

    gridWithoutNumbers.push(gridRow)
  }

  // Then assign cell numbers
  const numberedGrid = assignCellNumbers(gridWithoutNumbers)

  // Finally, create the full Cell objects with all properties
  const fullGrid: Grid = []

  for (let row = 0; row < rows; row++) {
    const gridRow: Cell[] = []

    for (let col = 0; col < cols; col++) {
      gridRow.push({
        row,
        col,
        isBlack: !!(numberedGrid[row]?.[col]?.isBlack),
        number: numberedGrid[row]?.[col]?.number,
      })
    }

    fullGrid.push(gridRow)
  }

  return fullGrid
}

/**
 * Gets all cells that are part of the same word starting from a given cell position
 * @param grid The crossword grid
 * @param row The starting row
 * @param col The starting column
 * @param direction The direction of the word ('across' or 'down')
 * @returns Array of cells in the word
 */
export function getAllCellsInWord(grid: Grid, row: number, col: number, direction: 'across' | 'down'): Cell[] {
  // Check that coordinates are valid
  if (row < 0 || col < 0 || row >= grid.length || !grid[row] || col >= grid[row].length) {
    return []
  }

  // Get all cells in the current word
  const cells: Cell[] = []

  // Find the start of the word
  let startRow = row
  let startCol = col

  if (direction === 'across') {
    // Find the leftmost cell of the word
    const startRowCells = grid[startRow]
    if (startRowCells) {
      while (startCol > 0 && startCol - 1 < startRowCells.length && !startRowCells[startCol - 1]?.isBlack) {
        startCol--
      }
    }

    // Collect all cells in the across word
    let currentCol = startCol
    const rowCells = grid[startRow]
    if (rowCells) {
      while (currentCol < rowCells.length && !rowCells[currentCol]?.isBlack) {
        const cell = rowCells[currentCol]
        if (cell) {
          cells.push(cell)
        }
        currentCol++
      }
    }
  }
  else {
    // Find the topmost cell of the word
    while (startRow > 0 && startRow - 1 < grid.length) {
      const aboveRow = grid[startRow - 1]
      if (!aboveRow || startCol >= aboveRow.length || aboveRow[startCol]?.isBlack) break
      startRow--
    }

    // Collect all cells in the down word
    let currentRow = startRow
    while (currentRow < grid.length) {
      const rowCells = grid[currentRow]
      if (!rowCells || startCol >= rowCells.length || rowCells[startCol]?.isBlack) break
      const cell = rowCells[startCol]
      if (cell) {
        cells.push(cell)
      }
      currentRow++
    }
  }

  return cells
}

/**
 * Finds the clue number and position for a cell in the grid
 * @param grid The crossword grid
 * @param row The cell's row
 * @param col The cell's column
 * @param direction The direction ('across' or 'down')
 * @returns The start cell of the word or null if not found
 */
export function findWordStart(grid: Grid, row: number, col: number, direction: 'across' | 'down'): Cell | null {
  // Check that coordinates are valid
  if (row < 0 || col < 0 || row >= grid.length || !grid[row] || col >= grid[row].length) {
    return null
  }

  // Navigate to the start of the word
  let startRow = row
  let startCol = col

  if (direction === 'across') {
    // Find the leftmost cell of the word
    const startRowCells = grid[startRow]
    if (startRowCells) {
      while (startCol > 0
        && startCol - 1 < startRowCells.length
        && !startRowCells[startCol - 1]?.isBlack) {
        startCol--
      }
    }
  }
  else {
    // Find the topmost cell of the word
    while (startRow > 0 && startRow - 1 < grid.length) {
      const aboveRow = grid[startRow - 1]
      if (!aboveRow || startCol >= aboveRow.length || aboveRow[startCol]?.isBlack) break
      startRow--
    }
  }

  // Get the cell at the start of the word
  return grid[startRow]?.[startCol] || null
}

/**
 * Checks if a cell is part of a word in the given direction
 * @param grid The crossword grid
 * @param cell The cell to check
 * @param direction The direction to check ('across' or 'down')
 * @returns True if the cell is part of a word in the given direction
 */
export function isCellInWordDirection(grid: Grid, cell: Cell, direction: 'across' | 'down'): boolean {
  const { row, col } = cell

  // Validate grid and cell coordinates
  if (row < 0 || col < 0 || row >= grid.length || !grid[row]) {
    return false
  }

  if (direction === 'across') {
    // Cell is part of an across word if it has a white cell to its left or right
    const rowCells = grid[row]
    if (!rowCells) return false
    const hasLeftCell = col > 0 && col - 1 < rowCells.length && !rowCells[col - 1]?.isBlack
    const hasRightCell = col + 1 < rowCells.length && !rowCells[col + 1]?.isBlack
    return hasLeftCell || hasRightCell
  }
  else {
    // Cell is part of a down word if it has a white cell above or below it
    const aboveRow = row > 0 && row - 1 < grid.length ? grid[row - 1] : undefined
    const belowRow = row + 1 < grid.length ? grid[row + 1] : undefined
    const hasAboveCell = !!aboveRow && col < aboveRow.length && !aboveRow[col]?.isBlack
    const hasBelowCell = !!belowRow && col < belowRow.length && !belowRow[col]?.isBlack
    return hasAboveCell || hasBelowCell
  }
}

/**
 * Finds a word in the same orientation in the grid by navigating in a specified direction
 * Iterates from the beginning of the current word in the specified direction,
 * wrapping to the top/bottom of the board when reaching the end/beginning,
 * looking for the first numbered cell that starts a word of the correct orientation.
 *
 * @param grid The crossword grid
 * @param currentPosition The current cell position
 * @param direction The word direction ('across' or 'down')
 * @param searchDirection The direction to search ('next' or 'previous')
 * @returns The first cell of the found word or null if not found
 */
export function findWordInSameOrientation(
  grid: Grid,
  currentPosition: { row: number, col: number },
  direction: 'across' | 'down',
  searchDirection: 'next' | 'previous',
): Cell | null {
  const cols = grid[0]?.length ?? 0
  if (!grid.length || !cols) return null

  // First, find the beginning of the current word
  const startCell = findWordStart(grid, currentPosition.row, currentPosition.col, direction)
  if (!startCell) return null

  // Set initial search position based on search direction
  let searchRow = startCell.row
  let searchCol = startCell.col

  if (searchDirection === 'next') {
    searchCol++ // Move right for 'next'
    // If we're at the end of a row, move to the next row
    if (searchCol >= cols) {
      searchRow++
      searchCol = 0
    }
  }
  else {
    searchCol-- // Move left for 'previous'
    // If we're at the beginning of a row, move to the previous row
    if (searchCol < 0) {
      searchRow--
      searchCol = cols - 1
    }
  }

  // Keep track of whether we've wrapped around to avoid infinite loop
  let wrappedAround = false

  // Set up the comparison predicates based on search direction
  const shouldContinueSearch = searchDirection === 'next'
    ? () => !wrappedAround || searchRow < startCell.row || (searchRow === startCell.row && searchCol <= startCell.col)
    : () => !wrappedAround || searchRow > startCell.row || (searchRow === startCell.row && searchCol >= startCell.col)

  const reachedBoundary = searchDirection === 'next'
    ? () => searchRow >= grid.length
    : () => searchRow < 0

  const moveToNext = () => {
    if (searchDirection === 'next') {
      searchCol++
      if (searchCol >= cols) {
        searchRow++
        searchCol = 0
      }
    }
    else {
      searchCol--
      if (searchCol < 0) {
        searchRow--
        if (searchRow >= 0) {
          searchCol = cols - 1
        }
      }
    }
  }

  const wrapAround = () => {
    if (searchDirection === 'next') {
      searchRow = 0
      searchCol = 0
    }
    else {
      searchRow = grid.length - 1
      searchCol = cols - 1
    }
    wrappedAround = true
  }

  while (shouldContinueSearch()) {
    // If we've reached the boundary of the grid, wrap around
    if (reachedBoundary()) {
      wrapAround()
    }

    // Check if this cell is a valid start of a word in the current direction
    const cell = grid[searchRow]?.[searchCol]

    if (cell && !cell.isBlack && cell.number !== undefined) {
      const searchRowCells = grid[searchRow]
      // For across words, check if this cell starts an across word
      if (direction === 'across' && searchRowCells) {
        // Cell is start of an across word if:
        // 1. It's the leftmost cell OR the cell to its left is black AND
        // 2. There's at least one white cell to its right (to form a word)
        const isLeftmost = searchCol === 0 || (searchRowCells[searchCol - 1]?.isBlack ?? true)
        const hasRightCell = searchCol < cols - 1 && !(searchRowCells[searchCol + 1]?.isBlack ?? true)

        if (isLeftmost && hasRightCell) {
          return cell // Found a valid across word start
        }
      }
      // For down words, check if this cell starts a down word
      else {
        // Cell is start of a down word if:
        // 1. It's the topmost cell OR the cell above it is black AND
        // 2. There's at least one white cell below it (to form a word)
        const isTopmost = searchRow === 0 || (grid[searchRow - 1]?.[searchCol]?.isBlack ?? true)
        const hasBelowCell = searchRow < grid.length - 1 && !(grid[searchRow + 1]?.[searchCol]?.isBlack ?? true)

        if (isTopmost && hasBelowCell) {
          return cell // Found a valid down word start
        }
      }
    }

    // Move to the next cell based on search direction
    moveToNext()
  }

  return null
}

/**
 * Finds the next word in the same orientation in the grid
 * @param grid The crossword grid
 * @param currentPosition The current cell position
 * @param direction The current direction ('across' or 'down')
 * @returns The first cell of the next word or null if not found
 */
export function findNextWordInSameOrientation(
  grid: Grid,
  currentPosition: { row: number, col: number },
  direction: 'across' | 'down',
): Cell | null {
  return findWordInSameOrientation(grid, currentPosition, direction, 'next')
}

/**
 * Finds the previous word in the same orientation in the grid
 * @param grid The crossword grid
 * @param currentPosition The current cell position
 * @param direction The current direction ('across' or 'down')
 * @returns The first cell of the previous word or null if not found
 */
export function findPreviousWordInSameOrientation(
  grid: Grid,
  currentPosition: { row: number, col: number },
  direction: 'across' | 'down',
): Cell | null {
  return findWordInSameOrientation(grid, currentPosition, direction, 'previous')
}
