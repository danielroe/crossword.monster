import type { Clue, Grid } from '#shared/types/grid'
import { gridSlots } from '../vision/clues'

function enumerationLength(text: string) {
  const match = /\((\d[\d\s,.'\-\u2013]*)\)\s*$/.exec(text)
  return match?.[1]?.split(/\D+/).filter(Boolean).reduce((sum, part) => sum + Number(part), 0)
}

/**
 * Flags each clue against the grid: uncertain when the grid has no entry for
 * it or its enumeration does not fit the entry. Clues without an enumeration
 * keep their flag.
 */
export function recheckClues(grid: Grid, clues: Clue[]): Clue[] {
  const slots = gridSlots(grid)
  return clues.map((clue) => {
    const slot = slots.find(s => s.number === clue.number && s.direction === clue.direction)
    const length = enumerationLength(clue.text)
    const uncertain = !slot || (length === undefined ? !!clue.uncertain : length !== slot.length)
    const { uncertain: _, ...rest } = clue
    return uncertain ? { ...rest, uncertain } : rest
  })
}
