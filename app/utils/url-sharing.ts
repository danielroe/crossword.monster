import { deflateSync, inflateSync } from 'fflate'
import type { Clue, Crossword, Grid } from '#shared/types/grid'

/**
 * The share payload lives in the URL fragment as base64url over a bit-packed binary stream.
 * Bit layout, most significant bit first:
 *
 *   version   3 bits   1
 *   flags     2 bits   bit 1: the clue texts are raw deflate; bit 0: the clues are every slot in order
 *   rows      6 bits   row count, 0 for an empty grid
 *   square    1 bit
 *   cols      6 bits   column count, only when not square
 *   body      uint byte count of the grid, clue and text sections together
 *   padding   0-7 bits zeros, to the next byte boundary
 *   grid      rows * cols bits, 1 for a black cell
 *   count     uint clue count, absent when the clues are every slot in order
 *   clues     per clue: uint number step and 1 bit direction, both absent when the clues are every
 *             slot in order
 *   padding   0-7 bits zeros, to the next byte boundary
 *   texts     each clue's UTF-8 text, separated by two zero bytes. A zero byte inside a text is
 *             written as a zero byte followed by a 1
 *
 * Integers use a 1/2/3/4 bit prefix code. Only the texts are worth deflating, and whichever of the raw
 * and deflated encodings is shorter is the one written.
 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const VERSION = 1
const FLAG_DEFLATE = 0b10
const FLAG_CANONICAL_CLUES = 0b01
/** Separates one clue's text from the next. A literal separator byte is escaped with `ESCAPE`. */
const SEPARATOR = 0
const ESCAPE = 1

class BitWriter {
  readonly bits: number[] = []

  write(value: number, count: number) {
    for (let i = count - 1; i >= 0; i--) this.bits.push((value >>> i) & 1)
  }

  writeBytes(bytes: Uint8Array) {
    for (const byte of bytes) this.write(byte, 8)
  }

  writeBits(bits: number[]) {
    for (const bit of bits) this.bits.push(bit)
  }

  alignToByte() {
    while (this.bits.length % 8 !== 0) this.bits.push(0)
  }

  writeUint(value: number) {
    if (value < 4) {
      this.write(0, 1)
      this.write(value, 2)
    }
    else if (value < 20) {
      this.write(0b10, 2)
      this.write(value - 4, 4)
    }
    else if (value < 148) {
      this.write(0b110, 3)
      this.write(value - 20, 7)
    }
    else {
      this.write(0b111, 3)
      this.write(value, 16)
    }
  }

  /** Clue numbers are almost always consecutive, so a single bit covers the common case. */
  writeNumberStep(step: number) {
    if (step === 1) {
      this.write(1, 1)
      return
    }
    this.write(0, 1)
    this.writeUint(zigzag(step))
  }

  toPayload(): string {
    let payload = ''
    for (let i = 0; i < this.bits.length; i += 6) {
      let chunk = 0
      for (let j = 0; j < 6; j++) chunk = (chunk << 1) | (this.bits[i + j] ?? 0)
      payload += ALPHABET[chunk]
    }
    return payload
  }
}

class BitReader {
  private offset = 0
  private readonly bits: number[]

  constructor(bits: number[]) {
    this.bits = bits
  }

  read(count: number): number {
    let value = 0
    for (let i = 0; i < count; i++) {
      if (this.offset >= this.bits.length) throw new Error('unexpected end of share link')
      value = (value << 1) | this.bits[this.offset++]!
    }
    return value
  }

  readBytes(count: number): Uint8Array {
    const bytes = new Uint8Array(count)
    for (let i = 0; i < count; i++) bytes[i] = this.read(8)
    return bytes
  }

  readUint(): number {
    if (this.read(1) === 0) return this.read(2)
    if (this.read(1) === 0) return this.read(4) + 4
    if (this.read(1) === 0) return this.read(7) + 20
    return this.read(16)
  }

  readNumberStep(): number {
    return this.read(1) === 1 ? 1 : unzigzag(this.readUint())
  }

  get bitsLeft(): number {
    return this.bits.length - this.offset
  }

  rest(): number[] {
    return this.bits.slice(this.offset)
  }

  alignToByte() {
    while (this.offset % 8 !== 0) this.read(1)
  }
}

function zigzag(value: number): number {
  return value < 0 ? -value * 2 - 1 : value * 2
}

function unzigzag(value: number): number {
  return value % 2 === 0 ? value / 2 : -(value + 1) / 2
}

function toBits(payload: string): number[] {
  const bits: number[] = []
  for (const char of payload) {
    const index = ALPHABET.indexOf(char)
    if (index === -1) throw new Error(`Invalid character in share link: ${char}`)
    for (let i = 5; i >= 0; i--) bits.push((index >>> i) & 1)
  }
  return bits
}

function joinTexts(texts: Uint8Array[]): Uint8Array {
  const bytes: number[] = []
  for (const [index, text] of texts.entries()) {
    if (index) {
      bytes.push(SEPARATOR, SEPARATOR)
    }
    for (const byte of text) {
      bytes.push(byte)
      if (byte === SEPARATOR) bytes.push(ESCAPE)
    }
  }
  return Uint8Array.from(bytes)
}

function splitTexts(blob: Uint8Array, count: number, decoder: TextDecoder): string[] {
  if (!count) return []

  const texts: string[] = []
  let text: number[] = []
  for (let index = 0; index < blob.length; index++) {
    const byte = blob[index]!
    if (byte !== SEPARATOR) {
      text.push(byte)
      continue
    }
    const next = blob[index + 1]
    if (next === SEPARATOR) {
      texts.push(decoder.decode(Uint8Array.from(text)))
      text = []
      index++
      continue
    }
    index++
    text.push(byte)
  }
  texts.push(decoder.decode(Uint8Array.from(text)))
  if (texts.length !== count) throw new Error('Share link is missing clue text')
  return texts
}

interface WordSlot {
  number: number
  direction: 'across' | 'down'
}

function wordSlots(grid: Grid): WordSlot[] {
  const rows = grid.length
  const cols = grid[0]?.length ?? 0
  const numbered = assignCellNumbers(grid.map((row, r) => row.map((cell, c) => ({ row: r, col: c, isBlack: !!cell.isBlack }))))
  const black = (r: number, c: number) => r < 0 || c < 0 || r >= rows || c >= cols || !!numbered[r]?.[c]?.isBlack

  const slots: WordSlot[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const number = numbered[r]?.[c]?.number
      if (number === undefined) continue
      if (black(r, c - 1) && !black(r, c + 1)) slots.push({ number, direction: 'across' })
      if (black(r - 1, c) && !black(r + 1, c)) slots.push({ number, direction: 'down' })
    }
  }
  return slots
}

/**
 * Encodes crossword grid structure and clues into a minimal string for URL sharing.
 * Solver answers are never included.
 */
export function encodeCrosswordData(grid: Grid, clues: Clue[]): string {
  try {
    const empty = !grid.length || !grid[0]?.length
    const rows = empty ? 0 : grid.length
    const cols = empty ? 0 : grid[0]!.length
    if (rows > 63 || cols > 63) throw new Error(`Grid of ${rows}x${cols} is too large to share`)

    const body = new BitWriter()
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) body.write(grid[row]?.[col]?.isBlack ? 1 : 0, 1)
    }

    const slots = wordSlots(grid)
    const canonical = clues.length === slots.length
      && clues.every((clue, index) => clue.number === slots[index]!.number && clue.direction === slots[index]!.direction)

    const texts: Uint8Array[] = []
    const encoder = new TextEncoder()
    if (!canonical) body.writeUint(clues.length)
    let previousNumber = 0
    for (const clue of clues) {
      if (!canonical) {
        body.writeNumberStep(clue.number - previousNumber)
        previousNumber = clue.number
        body.write(clue.direction === 'across' ? 0 : 1, 1)
      }
      texts.push(encoder.encode(clue.text))
    }
    body.alignToByte()
    const structureBytes = body.bits.length / 8

    const withHeader = (flags: number, bodyBytes: number) => {
      const writer = new BitWriter()
      writer.write(VERSION, 3)
      writer.write(flags, 2)
      writer.write(rows, 6)
      writer.write(rows === cols ? 1 : 0, 1)
      if (rows !== cols) writer.write(cols, 6)
      writer.writeUint(bodyBytes)
      writer.alignToByte()
      writer.writeBits(body.bits)
      return writer
    }

    const clueFlags = canonical ? FLAG_CANONICAL_CLUES : 0
    const blob = joinTexts(texts)
    const plain = withHeader(clueFlags, structureBytes + blob.length)
    plain.writeBytes(blob)
    const payload = plain.toPayload()

    try {
      const deflated = deflateSync(blob, { level: 9 })
      const writer = withHeader(clueFlags | FLAG_DEFLATE, structureBytes + deflated.length)
      writer.writeBytes(deflated)
      const compressed = writer.toPayload()
      if (compressed.length < payload.length) return compressed
    }
    catch {
      return payload
    }

    return payload
  }
  catch (error) {
    console.error('Error encoding crossword data:', error)
    return ''
  }
}

/**
 * Decodes a share payload, in either the current or the legacy JSON format
 */
export function decodeCrosswordData(base64Data: string): Crossword | null {
  try {
    return decodeBinaryCrosswordData(base64Data)
  }
  catch (error) {
    console.error('Error decoding crossword data:', error)
    return null
  }
}

function decodeBinaryCrosswordData(payload: string): Crossword {
  const reader = new BitReader(toBits(payload))

  if (reader.read(3) !== VERSION) throw new Error('Unsupported share link version')
  const flags = reader.read(2)

  const rows = reader.read(6)
  const square = reader.read(1) === 1
  const cols = square ? rows : reader.read(6)
  const bodyBytes = reader.readUint()
  reader.alignToByte()
  if ((reader.bitsLeft >> 3) !== bodyBytes) throw new Error('Share link is incomplete')

  // A deflated text blob fills the rest of the payload and lands on a byte boundary; the trailing bits
  // of the last payload character are padding.
  const body = new BitReader(reader.rest())

  const cells: { row: number, col: number, isBlack: boolean }[][] = []
  for (let row = 0; row < rows; row++) {
    const gridRow: { row: number, col: number, isBlack: boolean }[] = []
    for (let col = 0; col < cols; col++) gridRow.push({ row, col, isBlack: body.read(1) === 1 })
    cells.push(gridRow)
  }

  const grid = assignCellNumbers(cells) as Grid

  const canonical = (flags & FLAG_CANONICAL_CLUES) !== 0
  const slots = canonical ? wordSlots(grid) : []
  const clueCount = canonical ? slots.length : body.readUint()
  const structure: { number: number, direction: 'across' | 'down' }[] = []
  let number = 0
  for (let index = 0; index < clueCount; index++) {
    if (canonical) {
      const slot = slots[index]!
      structure.push({ number: slot.number, direction: slot.direction })
      continue
    }
    number += body.readNumberStep()
    structure.push({ number, direction: body.read(1) === 0 ? 'across' : 'down' })
  }

  body.alignToByte()
  const bytes = body.readBytes(body.bitsLeft >> 3)
  const decoder = new TextDecoder()
  const texts = splitTexts(flags & FLAG_DEFLATE ? inflateSync(bytes) : bytes, clueCount, decoder)
  const clues: Clue[] = structure.map(({ number, direction }, index) => ({
    number,
    direction,
    text: texts[index] ?? '',
  }))

  return { grid, clues }
}

/**
 * Decodes the crossword data in a URL hash, if present
 */
export function getShareDataFromUrl(hash: string): Crossword | null {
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
export function updateUrlWithShareData(grid: Grid, clues: Clue[]): void {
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
