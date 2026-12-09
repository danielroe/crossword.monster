import type { ClueSheet, Partition, Rect } from './page'
import type { OcrWord } from './spelling'
import { correctLine } from './spelling'

export type Direction = 'across' | 'down'

export interface Enumeration {
  /** As printed, without spaces: `7`, `3,4`, `2-5`. */
  value: string
  /** Total letters. */
  length: number
  /** Offset just past the enumeration in the clue text. */
  end: number
  /** Read with a separator that OCR dropped, such as `78` for `7,8`. */
  inferred?: boolean
}

export interface BBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface ParsedClue {
  number: number
  direction: Direction
  text: string
  /** Every bracketed enumeration in the text, to be checked against slot lengths. */
  enumerations: Enumeration[]
  bbox?: BBox
}

export interface Slot {
  number: number
  direction: Direction
  length: number
}

/**
 * - `ok`: the enumeration matches the slot length
 * - `unchecked`: there is no grid to check against
 * - `no-enumeration`: the slot exists but the clue has no enumeration
 * - `length-mismatch`: the enumeration does not match the slot
 * - `no-slot`: the grid has no entry with this number and direction
 */
export type Verdict = 'ok' | 'unchecked' | 'no-enumeration' | 'length-mismatch' | 'no-slot'

export interface ResolvedClue {
  number: number
  direction: Direction
  /** Clue text up to and including its enumeration. */
  text: string
  enumeration?: Enumeration
  verdict: Verdict
  /** The OCR pass the clue was taken from. */
  source: string
  bbox?: BBox
}

export interface OcrLine {
  text: string
  bbox: BBox
}

interface TesseractBlock {
  paragraphs: { lines: { words: OcrWord[], bbox: OcrLine['bbox'] }[] }[]
}

/** Flattens Tesseract's block output into lines, correcting likely misreads when given a dictionary. */
export function toOcrLines(blocks: TesseractBlock[] | null | undefined, dictionary?: Set<string>): OcrLine[] {
  return (blocks ?? [])
    .flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines))
    .map((line): OcrLine => ({
      text: (dictionary ? correctLine(line.words, dictionary) : line.words.map(word => word.text).join(' ')).replace(/\s+/g, ' ').trim(),
      bbox: line.bbox,
    }))
    .filter(line => line.text)
}

/** Entries in the grid, numbered in reading order. */
export function gridSlots(cells: { isBlack: boolean }[][]): Slot[] {
  const rows = cells.length
  const cols = cells[0]?.length ?? 0
  const white = (r: number, c: number) => r >= 0 && c >= 0 && r < rows && c < cols && !cells[r]![c]!.isBlack
  const slots: Slot[] = []
  let n = 0
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!white(r, c)) continue
      const across = !white(r, c - 1) && white(r, c + 1)
      const down = !white(r - 1, c) && white(r + 1, c)
      if (!across && !down) continue
      n++
      if (across) {
        let k = 0
        while (white(r, c + k)) k++
        slots.push({ number: n, direction: 'across', length: k })
      }
      if (down) {
        let k = 0
        while (white(r + k, c)) k++
        slots.push({ number: n, direction: 'down', length: k })
      }
    }
  }
  return slots
}

function unionBBox(a: BBox, b: BBox): BBox {
  return {
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }
}

/**
 * Joins clue numbers set in their own column to the text line level with
 * them, keeping the combined bounding box.
 */
export function joinHangingNumbers(lines: OcrLine[]): OcrLine[] {
  const isNumber = (l: OcrLine) => /^\d{1,3}$/.test(l.text)
  const merged = lines.map(l => ({ text: l.text, bbox: { ...l.bbox } }))
  const used = new Set<number>()
  lines.forEach((n, ni) => {
    if (!isNumber(n)) return
    const h = n.bbox.y1 - n.bbox.y0
    const target = lines
      .map((t, ti) => ({ t, ti }))
      .filter(({ t, ti }) => !isNumber(t) && !used.has(ti)
        && t.bbox.x0 > n.bbox.x0
        && t.bbox.x0 - n.bbox.x1 < 6 * h
        && Math.abs(t.bbox.y0 - n.bbox.y0) < 0.6 * h)
      .sort((a, b) => a.t.bbox.x0 - b.t.bbox.x0)[0]
    if (target) {
      const entry = merged[target.ti]!
      entry.text = `${n.text} ${entry.text}`
      entry.bbox = unionBBox(entry.bbox, n.bbox)
      used.add(target.ti)
      used.add(ni)
    }
  })
  return merged.filter((_, i) => !used.has(i) || !isNumber(lines[i]!))
}

/**
 * Parses OCR'd regions into clues. The direction carries over between
 * regions; continuation lines and the increasing-number rule do not, since
 * regions are not necessarily in reading order. A missing Down header is
 * inferred where numbering restarts at the first down entry.
 */
export function parseClues(regions: (string | OcrLine)[][], slots: Slot[] | null = null): ParsedClue[] {
  const firstDown = Math.min(...(slots ?? []).filter(s => s.direction === 'down').map(s => s.number), slots ? Infinity : 1)
  const clues: ParsedClue[] = []
  let direction: Direction | null = null
  for (const lines of regions) {
    let current: ParsedClue | null = null
    const last = { across: 0, down: 0 }
    for (const item of lines) {
      const raw = typeof item === 'string' ? item : item.text
      const bbox = typeof item === 'string' ? undefined : item.bbox
      let line = raw.replace(/^[|\s,.'‘’`*•]+/, '')
      const header = /^(across|down)\b[:\s]*(.*)$/i.exec(line)
      if (header) {
        direction = header[1]!.toLowerCase() as Direction
        current = null
        if (!header[2]) continue
        line = header[2]
      }
      if (!direction) continue
      const start = /^(\d{1,3})\s*[.:)]?\s+(.+)$/.exec(line)
      const n = start ? Number(start[1]) : 0
      if (start && direction === 'across' && n === firstDown && last.across > n) {
        direction = 'down'
      }
      if (start && n > last[direction] && n < last[direction] + 40) {
        current = { number: n, direction, text: start[2]!, enumerations: [], ...(bbox ? { bbox: { ...bbox } } : {}) }
        clues.push(current)
        last[direction] = n
      }
      else if (current) {
        current.text += ` ${line}`
        if (bbox) current.bbox = current.bbox ? unionBBox(current.bbox, bbox) : { ...bbox }
      }
    }
  }
  for (const c of clues) {
    c.text = c.text.replace(/\s+/g, ' ').replace(/ ?\| ?/g, ' I ').trim()
    c.enumerations = [...c.text.matchAll(/\((\d[\d\s,.\-–']*)(?:\)|$)/g)].flatMap((m) => {
      const value = m[1]!.replace(/\s/g, '')
      const end = m.index + m[0].length
      const literal = { value, length: value.split(/\D+/).filter(Boolean).reduce((s, x) => s + Number(x), 0), end }
      if (!/^\d{2,3}$/.test(value)) return [literal]
      return [literal, ...digitSplits(value).map(length => ({ value, length, end, inferred: true }))]
    })
  }
  return clues
}

/** Letter totals for every way of splitting a run of digits into separate numbers. */
function digitSplits(digits: string): number[] {
  const totals = new Set<number>()
  const walk = (rest: string, sum: number, parts: number) => {
    if (!rest) {
      if (parts > 1) totals.add(sum)
      return
    }
    for (let k = 1; k <= Math.min(2, rest.length); k++) {
      if (rest[0] === '0') return
      walk(rest.slice(k), sum + Number(rest.slice(0, k)), parts + 1)
    }
  }
  walk(digits, 0, 0)
  return [...totals]
}

/** Checks a clue against the grid, choosing the enumeration that fits its slot. */
export function resolveClue(clue: ParsedClue, slots: Slot[] | null, source = ''): ResolvedClue {
  const slot = slots?.find(s => s.number === clue.number && s.direction === clue.direction)
  const trailing = clue.enumerations.findLast(e => !e.inferred && e.end >= clue.text.length - 1)
  const enumeration = (slot && clue.enumerations.find(e => e.length === slot.length)) ?? trailing
  const text = enumeration
    ? clue.text.slice(0, enumeration.end).replace(/\(([^)]*)$/, '($1)')
    : clue.text
  const verdict: Verdict = !slots
    ? 'unchecked'
    : !slot
        ? 'no-slot'
        : !enumeration
            ? 'no-enumeration'
            : enumeration.length === slot.length ? 'ok' : 'length-mismatch'
  return { number: clue.number, direction: clue.direction, text, enumeration, verdict, source, ...(clue.bbox ? { bbox: clue.bbox } : {}) }
}

const RANK: Record<Verdict, number> = { 'ok': 3, 'unchecked': 2, 'no-enumeration': 2, 'length-mismatch': 1, 'no-slot': 0 }

/** Keeps, for each clue, the reading that validates best against the grid. */
export function mergeReadings(readings: { source: string, clues: ParsedClue[] }[], slots: Slot[] | null): ResolvedClue[] {
  const best = new Map<string, ResolvedClue>()
  for (const { source, clues } of readings) {
    for (const clue of clues) {
      const key = `${clue.number}${clue.direction}`
      const resolved = resolveClue(clue, slots, source)
      const previous = best.get(key)
      if (!previous || RANK[resolved.verdict] > RANK[previous.verdict]) best.set(key, resolved)
    }
  }
  return [...best.values()].sort((a, b) => a.direction.localeCompare(b.direction) || a.number - b.number)
}

/** Whether a clue checks out against the grid, given whether the puzzle prints enumerations at all. */
function isConfirmed(clue: ResolvedClue, enumerated: boolean) {
  return clue.verdict === 'ok' || (!enumerated && clue.verdict === 'no-enumeration')
}

/**
 * Whether the puzzle prints enumerations. Puzzles without them have next to
 * none, while a noisy reading of one that does still finds some.
 */
export function isEnumerated(clues: ResolvedClue[]) {
  return clues.filter(c => c.enumeration).length > clues.length / 5
}

/** Below this share of confirmed entries, a reading is mostly noise. */
export const MIN_CLUE_COVERAGE = 0.3

/**
 * Returns the clues when enough of the grid's entries have a confirmed clue,
 * and an empty list when too few do to be worth showing.
 */
export function usableClues(clues: ResolvedClue[], slots: Slot[]): ResolvedClue[] {
  if (!slots.length) return []
  const enumerated = isEnumerated(clues)
  const confirmed = clues.filter(c => isConfirmed(c, enumerated)).length
  return confirmed / slots.length >= MIN_CLUE_COVERAGE ? clues : []
}

export type SheetVariant = 'plain' | 'flat'

export interface ReadCluesOptions {
  slots: Slot[] | null
  partitions: ClueSheet['partitions']
  /** Encoded page image for OCR, in the plain or background-flattened variant. */
  page: (variant: SheetVariant) => Promise<Uint8Array>
  recognise: (image: Uint8Array, rectangle: Rect) => Promise<OcrLine[]>
  /** Called before each region of the page is read. */
  onRegion?: (region: ReadRegion) => void
}

export interface ReadRegion {
  pass: number
  passes: number
  variant: SheetVariant
  rectangles: Rect[]
  index: number
}

/** OCR passes in order of how often each supplies the winning reading. */
const PLAN: [SheetVariant, Partition][] = [
  ['plain', 'page'],
  ['plain', 'columns'],
  ['flat', 'columns'],
  ['plain', 'bands'],
  ['flat', 'page'],
  ['flat', 'bands'],
]

/**
 * Reads clues in several OCR passes over different page variants and
 * partitions, stopping once every slot in the grid has a settled clue.
 */
export async function readClues({ slots, partitions, page, recognise, onRegion }: ReadCluesOptions) {
  const plan = PLAN.filter(([, partition]) => partitions[partition]?.length)
  const readings: { source: string, clues: ParsedClue[] }[] = []
  const images = new Map<SheetVariant, Promise<Uint8Array>>()
  let clues: ResolvedClue[] = []
  for (const [variant, partition] of plan) {
    if (!images.has(variant)) images.set(variant, page(variant))
    const image = await images.get(variant)!
    const rectangles = partitions[partition]!
    const regions: OcrLine[][] = []
    for (const [index, rectangle] of rectangles.entries()) {
      onRegion?.({ pass: readings.length + 1, passes: plan.length, variant, rectangles, index })
      regions.push(joinHangingNumbers(await recognise(image, rectangle)))
    }
    readings.push({ source: `${variant}/${partition}`, clues: parseClues(regions, slots) })
    clues = mergeReadings(readings, slots)
    const enumerated = isEnumerated(clues)
    if (slots?.every(s => clues.some(c => c.number === s.number && c.direction === s.direction && isConfirmed(c, enumerated)))) break
  }
  return { clues, passes: readings.length }
}
