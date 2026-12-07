export interface Cell {
  row: number
  col: number
  number?: number
  isBlack: boolean
  value?: string
}

export interface Clue {
  number: number
  text: string
  direction: 'across' | 'down'
}

export type Grid = Cell[][]

export interface Crossword {
  grid: Grid
  clues: Clue[]
}
