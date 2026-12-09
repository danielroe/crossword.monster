export interface Cell {
  row: number
  col: number
  number?: number
  isBlack: boolean
  value?: string
  /** The scan guessed at this cell: it was flipped to restore the grid's symmetry. */
  uncertain?: boolean
}

export interface Clue {
  number: number
  text: string
  direction: 'across' | 'down'
  /** The scan read this clue, but it did not check out against the grid. */
  uncertain?: boolean
}

export type Grid = Cell[][]

/** Where a clue sits in the photographed page, as fractions of the image. */
export interface ClueSource {
  corners: [x: number, y: number][]
  /** Width-to-height ratio of the upright clue block. */
  aspect: number
}

/** Where the grid sits in the photographed page, as fractions of the image. */
export interface ScanSource {
  corners: [x: number, y: number][]
  rows: number
  cols: number
  clues?: Record<string, ClueSource>
  /** Clues OCR read that did not match a slot on the grid. */
  unclaimed?: Clue[]
}

export interface Crossword {
  grid: Grid
  clues: Clue[]
  unclaimed?: Clue[]
  source?: ScanSource | null
}
