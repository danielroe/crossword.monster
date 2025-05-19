import { describe, it, expect } from 'vitest'

const _ = { isBlack: true }
const X = { isBlack: false }
const x = undefined

describe('assignCellNumbers', () => {
  it('assigns correct numbers to cells in a simple grid', () => {
    const grid = [
      [X, X, X, X, X],
      [X, _, X, _, X],
      [X, X, X, _, X],
      [X, _, X, X, X],
    ]

    const result = assignCellNumbers(grid)
    const expectedResult = [
      [1, x, 2, x, 3],
      [x, x, x, x, x],
      [4, x, x, x, x],
      [x, x, 5, x, x],
    ]

    for (let row = 0; row < result.length; row++) {
      for (let col = 0; col < result[row]!.length; col++) {
        expect(result[row]![col]!.number).toBe(expectedResult[row]![col])
      }
    }
  })
})

describe('compressGrid and expandGrid', () => {
  it('compresses and expands a grid correctly', () => {
    const grid: { isBlack: boolean }[][] = [
      [X, _],
      [_, X],
    ]

    const compressed = compressGrid(grid)
    expect(expandGrid(compressed)).toMatchObject([
      [X, _],
      [_, X],
    ])
  })

  it('handles empty grids', () => {
    const grid: { isBlack: boolean }[][] = []

    const compressed = compressGrid(grid)
    expect(compressed.rows).toBe(0)
    expect(compressed.cols).toBe(0)
    expect(compressed.pattern).toBe('')

    // Expanding an empty grid should return an empty array
    const expanded = expandGrid({ rows: 0, cols: 0, pattern: '' })
    expect(expanded).toEqual([])
  })

  it('handles larger grids', () => {
    const grid: { isBlack: boolean }[][] = [
      [X, X, X],
      [X, _, X],
      [X, X, X],
    ]

    const compressed = compressGrid(grid)
    expect(expandGrid(compressed)).toMatchObject(grid)
  })

  it('provides efficient base64 compression', () => {
    // create a checkered pattern for testing
    const grid: { isBlack: boolean }[][] = Array(15).fill(0).map((_, rowIndex) =>
      Array(15).fill(0).map((_, colIndex) => ({
        isBlack: (rowIndex + colIndex) % 3 === 0,
      })),
    )

    const compressed = compressGrid(grid)
    expect(compressed.pattern.length).toBeLessThanOrEqual(38)

    const expanded = expandGrid(compressed)
    for (let row = 0; row < 15; row++) {
      for (let col = 0; col < 15; col++) {
        expect(expanded[row]![col]!.isBlack).toBe(grid[row]![col]!.isBlack)
      }
    }
  })
})

// Create a test grid with the required cell structure
function createTestGrid(): Cell[][] {
  /*
    This creates a grid that looks like:
    1 2 3 _ 4
    5 X X _ X
    6 X X X X
    _ _ 7 X X
    8 9 X X X

    Where:
    - Numbers indicate cell numbers
    - _ represents black cells
    - X represents white cells without numbers
  */
  return [
    [
      { row: 0, col: 0, isBlack: false, number: 1 },
      { row: 0, col: 1, isBlack: false, number: 2 },
      { row: 0, col: 2, isBlack: false, number: 3 },
      { row: 0, col: 3, isBlack: true },
      { row: 0, col: 4, isBlack: false, number: 4 },
    ],
    [
      { row: 1, col: 0, isBlack: false, number: 5 },
      { row: 1, col: 1, isBlack: false },
      { row: 1, col: 2, isBlack: false },
      { row: 1, col: 3, isBlack: true },
      { row: 1, col: 4, isBlack: false },
    ],
    [
      { row: 2, col: 0, isBlack: false, number: 6 },
      { row: 2, col: 1, isBlack: false },
      { row: 2, col: 2, isBlack: false },
      { row: 2, col: 3, isBlack: false },
      { row: 2, col: 4, isBlack: false },
    ],
    [
      { row: 3, col: 0, isBlack: true },
      { row: 3, col: 1, isBlack: true },
      { row: 3, col: 2, isBlack: false, number: 7 },
      { row: 3, col: 3, isBlack: false },
      { row: 3, col: 4, isBlack: false },
    ],
    [
      { row: 4, col: 0, isBlack: false, number: 8 },
      { row: 4, col: 1, isBlack: false, number: 9 },
      { row: 4, col: 2, isBlack: false },
      { row: 4, col: 3, isBlack: false },
      { row: 4, col: 4, isBlack: false },
    ],
  ]
}

// Visual representation of our grid for test validation:
// [
//   [X, X, X, _, X],
//   [X, X, X, _, X],
//   [X, X, X, X, X],
//   [_, _, X, X, X],
//   [X, X, X, X, X]
// ]

describe('getAllCellsInWord', () => {
  it('should return all cells in an across word', () => {
    const grid = createTestGrid()
    // Testing the first row, "1 across" which should contain cells (0,0), (0,1), (0,2)
    const cells = getAllCellsInWord(grid, 0, 1, 'across')

    expect(cells).toHaveLength(3)
    expect(cells.map(c => [c.row, c.col])).toEqual([
      [0, 0], [0, 1], [0, 2],
    ])
  })

  it('should return all cells in a down word', () => {
    const grid = createTestGrid()
    // Testing the first column, "1 down" which should contain cells (0,0), (1,0), (2,0)
    const cells = getAllCellsInWord(grid, 1, 0, 'down')

    expect(cells).toHaveLength(3)
    expect(cells.map(c => [c.row, c.col])).toEqual([
      [0, 0], [1, 0], [2, 0],
    ])
  })

  it('should handle a word that spans the entire row', () => {
    const grid = createTestGrid()
    // Testing row 2, "6 across" which should contain cells across the entire row
    const cells = getAllCellsInWord(grid, 2, 2, 'across')

    expect(cells).toHaveLength(5)
    expect(cells.map(c => [c.row, c.col])).toEqual([
      [2, 0], [2, 1], [2, 2], [2, 3], [2, 4],
    ])
  })
})

describe('findWordStart', () => {
  it('should find the start cell of an across word', () => {
    const grid = createTestGrid()
    const startCell = findWordStart(grid, 0, 2, 'across')

    expect(startCell).not.toBeNull()
    expect(startCell?.row).toBe(0)
    expect(startCell?.col).toBe(0)
    expect(startCell?.number).toBe(1)
  })

  it('should find the start cell of a down word', () => {
    const grid = createTestGrid()
    const startCell = findWordStart(grid, 2, 0, 'down')

    expect(startCell).not.toBeNull()
    expect(startCell?.row).toBe(0)
    expect(startCell?.col).toBe(0)
    expect(startCell?.number).toBe(1)
  })

  it('should return the same cell if already at the start of a word', () => {
    const grid = createTestGrid()
    const startCell = findWordStart(grid, 0, 0, 'across')

    expect(startCell).not.toBeNull()
    expect(startCell?.row).toBe(0)
    expect(startCell?.col).toBe(0)
    expect(startCell?.number).toBe(1)
  })

  it('should handle out of bounds gracefully', () => {
    const grid = createTestGrid()
    const startCell = findWordStart(grid, 10, 10, 'across')

    expect(startCell).toBeNull()
  })
})

describe('isCellInWordDirection', () => {
  it('should return true for a cell in an across word', () => {
    const grid = createTestGrid()
    const result = isCellInWordDirection(grid, grid[0]![1]!, 'across')

    expect(result).toBe(true)
  })

  it('should return true for a cell in a down word', () => {
    const grid = createTestGrid()
    const result = isCellInWordDirection(grid, grid[1]![0]!, 'down')

    expect(result).toBe(true)
  })

  it('should return false for a cell not in an across word', () => {
    // Custom grid with an isolated cell
    //   _ _ _ _ X _
    const isolatedCell = { row: 0, col: 4, isBlack: false }
    const customGrid: Cell[][] = [
      [
        { row: 0, col: 0, isBlack: true },
        { row: 0, col: 1, isBlack: true },
        { row: 0, col: 2, isBlack: true },
        { row: 0, col: 3, isBlack: true },
        isolatedCell,
        { row: 0, col: 5, isBlack: true },
      ],
    ]

    const result = isCellInWordDirection(customGrid, isolatedCell, 'across')
    expect(result).toBe(false)
  })

  it('should return false for a cell not in a down word', () => {
    // Custom grid with an isolated cell
    //   _
    //   X
    //   _
    const isolatedCell = { row: 1, col: 0, isBlack: false }
    const customGrid: Cell[][] = [
      [{ row: 0, col: 0, isBlack: true }],
      [isolatedCell],
      [{ row: 2, col: 0, isBlack: true }],
    ]

    const result = isCellInWordDirection(customGrid, isolatedCell, 'down')
    expect(result).toBe(false)
  })
})

describe('findNextWordInSameOrientation', () => {
  it('should find the next across word', () => {
    const grid = createTestGrid()

    // Start at "1 across", should find "5 across"
    const nextCell = findNextWordInSameOrientation(
      grid,
      { row: 0, col: 0 },
      'across',
    )

    expect(nextCell).not.toBeNull()
    expect(nextCell?.row).toBe(1)
    expect(nextCell?.col).toBe(0)
    expect(nextCell?.number).toBe(5)
  })

  it('should find the next down word', () => {
    const grid = createTestGrid()

    // Start at "1 down", should find "2 down"
    const nextCell = findNextWordInSameOrientation(
      grid,
      { row: 0, col: 0 },
      'down',
    )

    expect(nextCell).not.toBeNull()
    expect(nextCell?.row).toBe(0)
    expect(nextCell?.col).toBe(1)
    expect(nextCell?.number).toBe(2)
  })

  it('should wrap around to the first word when at the last word', () => {
    const grid = createTestGrid()

    // Start at "8 across" (last across clue), should wrap to "1 across"
    const nextCell = findNextWordInSameOrientation(
      grid,
      { row: 4, col: 0 },
      'across',
    )

    expect(nextCell).not.toBeNull()
    expect(nextCell?.row).toBe(0)
    expect(nextCell?.col).toBe(0)
    expect(nextCell?.number).toBe(1)
  })
})

describe('findPreviousWordInSameOrientation', () => {
  it('should find the previous across word', () => {
    const grid = createTestGrid()

    // Start at "5 across", should find "1 across"
    const prevCell = findPreviousWordInSameOrientation(
      grid,
      { row: 1, col: 0 },
      'across',
    )

    expect(prevCell).not.toBeNull()
    expect(prevCell?.row).toBe(0)
    expect(prevCell?.col).toBe(0)
    expect(prevCell?.number).toBe(1)
  })

  it('should find the previous down word', () => {
    const grid = createTestGrid()

    // Start at "2 down", should find "1 down"
    const prevCell = findPreviousWordInSameOrientation(
      grid,
      { row: 0, col: 1 },
      'down',
    )

    expect(prevCell).not.toBeNull()
    expect(prevCell?.row).toBe(0)
    expect(prevCell?.col).toBe(0)
    expect(prevCell?.number).toBe(1)
  })

  it('should wrap around to the last word when at the first word', () => {
    const grid = createTestGrid()

    // Start at "1 across", should wrap to "8 across"
    const prevCell = findPreviousWordInSameOrientation(
      grid,
      { row: 0, col: 0 },
      'across',
    )

    expect(prevCell).not.toBeNull()
    expect(prevCell?.row).toBe(4)
    expect(prevCell?.col).toBe(0)
    expect(prevCell?.number).toBe(8)
  })
})
