import type { Clue, Grid } from '#shared/types/grid'
import { gridSlots } from '../vision/clues'

function enumerationLength(text: string) {
  const match = /\((\d[\d\s,.'\-\u2013]*)\)\s*$/.exec(text)
  return match?.[1]?.split(/\D+/).filter(Boolean).reduce((sum, part) => sum + Number(part), 0)
}

/** Checks whether a clue's enumeration length differs from its slot, falling back when unenumerated. */
export function isClueUncertain(text: string, slotLength: number, fallbackUncertain = false): boolean {
  const length = enumerationLength(text)
  return length === undefined ? fallbackUncertain : length !== slotLength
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
    const uncertain = !slot || isClueUncertain(clue.text, slot.length, !!clue.uncertain)
    const { uncertain: _, ...rest } = clue
    return uncertain ? { ...rest, uncertain } : rest
  })
}

/**
 * Matches clues and previously unclaimed clues against the grid's current slots.
 * Unclaimed clues whose slot now exists are claimed automatically, while clues
 * whose slot vanished move to unclaimed.
 */
export function reconcileClues(grid: Grid, clues: Clue[], unclaimed: Clue[] = []): { clues: Clue[], unclaimed: Clue[] } {
  const slots = gridSlots(grid)
  const slotByKey = new Map(slots.map(slot => [`${slot.number}-${slot.direction}`, slot]))
  const matched = new Map<string, Clue>()
  const nextUnclaimed: Clue[] = []
  const seenUnclaimed = new Set<string>()

  const pushUnclaimed = (clue: Clue) => {
    const { uncertain: _, ...rest } = clue
    const dedupeKey = `${rest.number}-${rest.direction}:${rest.text}`
    if (seenUnclaimed.has(dedupeKey)) return
    seenUnclaimed.add(dedupeKey)
    nextUnclaimed.push(rest)
  }

  for (const clue of clues) {
    const key = `${clue.number}-${clue.direction}`
    const slot = slotByKey.get(key)
    if (slot && !matched.has(key)) {
      const { uncertain: _, ...rest } = clue
      const uncertain = isClueUncertain(clue.text, slot.length, !!clue.uncertain)
      matched.set(key, uncertain ? { ...rest, uncertain } : rest)
    }
    else {
      pushUnclaimed(clue)
    }
  }

  for (const clue of unclaimed) {
    const key = `${clue.number}-${clue.direction}`
    const slot = slotByKey.get(key)
    if (slot && !matched.has(key)) {
      const { uncertain: _, ...rest } = clue
      const uncertain = isClueUncertain(clue.text, slot.length, false)
      matched.set(key, uncertain ? { ...rest, uncertain } : rest)
    }
    else {
      pushUnclaimed(clue)
    }
  }

  const compare = (a: Clue, b: Clue) => a.direction.localeCompare(b.direction) || a.number - b.number
  return {
    clues: [...matched.values()].sort(compare),
    unclaimed: nextUnclaimed.sort(compare),
  }
}
