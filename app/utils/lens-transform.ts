import type { ClueSource, ScanSource } from '#shared/types/grid'
import type { BBox, Direction, Slot } from '../vision/clues'
import type { Mat3 } from '../vision/geometry'
import { applyHomography, perspectiveTransform } from '../vision/geometry'

const homographyCache = new WeakMap<ScanSource['corners'], ReturnType<typeof perspectiveTransform>>()

export interface PatchTransform {
  a: number
  b: number
  c: number
  d: number
  e: number
  f: number
}

interface CellPatchOptions {
  source: ScanSource
  row: number
  col: number
  /** Canvas side in CSS pixels. */
  size: number
  imageWidth: number
  imageHeight: number
  /** How many cells of the page fit across the lens. */
  cellsAcross?: number
}

/**
 * The canvas transform that draws one grid cell's patch of the photographed
 * page into a square lens. Cells are found on a page the camera saw at an
 * angle, so the cell's position comes from the grid quad's homography; the
 * patch is placed using the cell's own across and down edges as axes, which
 * keeps the patch upright in the lens whatever the page's rotation.
 */
export function cellPatchTransform({
  source,
  row,
  col,
  size,
  imageWidth,
  imageHeight,
  cellsAcross = 2.4,
}: CellPatchOptions): PatchTransform | null {
  if (!(size > 0) || !(imageWidth > 0) || !(imageHeight > 0)) return null
  if (source.corners.length < 4 || !(source.rows > 0) || !(source.cols > 0)) return null
  if (row < 0 || col < 0 || row >= source.rows || col >= source.cols) return null

  let unitToPage = homographyCache.get(source.corners)
  if (unitToPage === undefined) {
    unitToPage = perspectiveTransform([[0, 0], [1, 0], [1, 1], [0, 1]], source.corners)
    homographyCache.set(source.corners, unitToPage)
  }
  if (!unitToPage) return null

  const u = col / source.cols
  const v = row / source.rows
  const at = (x: number, y: number) => applyHomography(unitToPage, [x, y])
  const origin = at(u, v)
  const across = at(u + 1 / source.cols, v)
  const down = at(u, v + 1 / source.rows)

  const exX = (across[0] - origin[0]) * imageWidth
  const exY = (across[1] - origin[1]) * imageHeight
  const eyX = (down[0] - origin[0]) * imageWidth
  const eyY = (down[1] - origin[1]) * imageHeight

  const perCell = size / cellsAcross
  const margin = 0.5 - size / (2 * perCell)

  return {
    a: exX / perCell,
    b: eyX / perCell,
    c: exY / perCell,
    d: eyY / perCell,
    e: origin[0] * imageWidth + margin * exX + margin * eyX,
    f: origin[1] * imageHeight + margin * exY + margin * eyY,
  }
}

export interface GridResize {
  top: number
  bottom: number
  left: number
  right: number
}

interface CluePatchOptions {
  clue: ClueSource
  /** Canvas width in CSS pixels. */
  width: number
  /** Canvas height in CSS pixels. */
  height: number
  imageWidth: number
  imageHeight: number
}

/**
 * The canvas transform that draws one photographed clue upright into a
 * rectangular lens canvas.
 */
export function cluePatchTransform({
  clue,
  width,
  height,
  imageWidth,
  imageHeight,
}: CluePatchOptions): PatchTransform | null {
  if (!(width > 0) || !(height > 0) || !(imageWidth > 0) || !(imageHeight > 0)) return null
  if (clue.corners.length < 4) return null

  const [sourceTl, sourceTr, sourceBr, sourceBl] = clue.corners as [[number, number], [number, number], [number, number], [number, number]]
  const ex0 = sourceTr[0] - sourceTl[0]
  const ex1 = sourceTr[1] - sourceTl[1]
  const ey0 = sourceBl[0] - sourceTl[0]
  const ey1 = sourceBl[1] - sourceTl[1]
  const determinant = ex0 * ey1 - ex1 * ey0
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-12) return null

  const dx = sourceBr[0] - sourceTl[0]
  const dy = sourceBr[1] - sourceTl[1]
  const u = (dx * ey1 - dy * ey0) / determinant
  const v = (ex0 * dy - ex1 * dx) / determinant
  const u0 = Math.min(0, u)
  const u1 = Math.max(1, u)
  const v0 = Math.min(0, v)
  const v1 = Math.max(1, v)

  const at = (x: number, y: number): [number, number] => [
    (sourceTl[0] + x * ex0 + y * ey0) * imageWidth,
    (sourceTl[1] + x * ex1 + y * ey1) * imageHeight,
  ]
  const tl = at(u0, v0)
  const tr = at(u1, v0)
  const bl = at(u0, v1)

  return {
    a: (tr[0] - tl[0]) / width,
    b: (bl[0] - tl[0]) / height,
    c: (tr[1] - tl[1]) / width,
    d: (bl[1] - tl[1]) / height,
    e: tl[0],
    f: tl[1],
  }
}

function projectPoint(m: Mat3, x: number, y: number): [number, number] | null {
  const w = m[6] * x + m[7] * y + m[8]
  if (!(w > 0.05)) return null
  const [px, py] = applyHomography(m, [x, y])
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null
  return [px, py]
}

interface BuildClueSourcesOptions {
  clues: { number: number, direction: Direction, bbox?: BBox }[]
  slots: Slot[]
  sourceFromTarget?: Mat3
  imageWidth: number
  imageHeight: number
}

/**
 * Converts OCR clue bounding boxes on the rectified page into normalised
 * corners in the original photo. Missing slots that sit between two read clues
 * in the same column receive the band between them so the clue lens still works
 * when OCR skipped an entry.
 */
export function buildClueSources({
  clues,
  slots,
  sourceFromTarget,
  imageWidth,
  imageHeight,
}: BuildClueSourcesOptions): Record<string, ClueSource> | undefined {
  if (!sourceFromTarget || !(imageWidth > 0) || !(imageHeight > 0)) return undefined

  const toSource = (bbox: BBox, generousY = false): ClueSource | null => {
    const bw = bbox.x1 - bbox.x0
    const bh = bbox.y1 - bbox.y0
    if (!(bw > 0 && bh > 0)) return null

    const padY = generousY
      ? Math.min(16, Math.max(6, bh * 0.12))
      : Math.min(10, Math.max(4, bh * 0.06))
    const padX = Math.min(18, Math.max(8, bh * 0.14))
    const x0 = bbox.x0 - padX
    const y0 = bbox.y0 - padY
    const x1 = bbox.x1 + padX
    const y1 = bbox.y1 + padY

    const projected = ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const)
      .map(([x, y]) => projectPoint(sourceFromTarget, x, y))
    if (projected.some(point => !point)) return null

    return {
      corners: (projected as [number, number][]).map(([x, y]) => [x / imageWidth, y / imageHeight]),
      aspect: (x1 - x0) / (y1 - y0),
    }
  }

  const sources: Record<string, ClueSource> = {}
  const byDirection: Record<Direction, { number: number, bbox: BBox }[]> = { across: [], down: [] }

  for (const clue of clues) {
    if (!clue.bbox) continue
    const source = toSource(clue.bbox)
    if (!source) continue
    sources[`${clue.number}-${clue.direction}`] = source
    byDirection[clue.direction].push({ number: clue.number, bbox: clue.bbox })
  }

  for (const direction of ['across', 'down'] as const) {
    byDirection[direction].sort((a, b) => a.number - b.number)
  }

  for (const slot of slots) {
    const key = `${slot.number}-${slot.direction}`
    if (sources[key]) continue
    const list = byDirection[slot.direction]
    let prev: BBox | undefined
    let next: BBox | undefined
    for (const entry of list) {
      if (entry.number < slot.number) prev = entry.bbox
      else if (entry.number > slot.number) {
        next = entry.bbox
        break
      }
    }
    if (!prev || !next) continue

    const overlapX = Math.min(prev.x1, next.x1) - Math.max(prev.x0, next.x0)
    const minWidth = Math.min(prev.x1 - prev.x0, next.x1 - next.x0)
    const prevHeight = prev.y1 - prev.y0
    const nextHeight = next.y1 - next.y0
    const gap = next.y0 - prev.y1
    if (!(minWidth > 0) || overlapX / minWidth < 0.4 || gap < Math.min(prevHeight, nextHeight) * 0.3 || gap > Math.max(prevHeight, nextHeight) * 6) continue

    const interpolated = toSource({
      x0: Math.min(prev.x0, next.x0),
      y0: prev.y1,
      x1: Math.max(prev.x1, next.x1),
      y1: next.y0,
    }, true)
    if (interpolated) sources[key] = interpolated
  }

  return Object.keys(sources).length ? sources : undefined
}

/**
 * Updates a scan's grid quad and cell counts when rows or columns are added or
 * removed on any edge in the grid editor.
 */
export function adjustScanSource(source: ScanSource, deltas: GridResize): ScanSource {
  if (!deltas.top && !deltas.bottom && !deltas.left && !deltas.right) return source
  const rows = source.rows + deltas.top + deltas.bottom
  const cols = source.cols + deltas.left + deltas.right
  if (!(rows > 0 && cols > 0)) return source

  let corners = source.corners
  if (source.corners.length >= 4 && source.rows > 0 && source.cols > 0) {
    const unitToPage = perspectiveTransform([[0, 0], [1, 0], [1, 1], [0, 1]], source.corners)
    if (unitToPage) {
      const u0 = -deltas.left / source.cols
      const u1 = 1 + deltas.right / source.cols
      const v0 = -deltas.top / source.rows
      const v1 = 1 + deltas.bottom / source.rows
      const projected = ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as const)
        .map(([u, v]) => projectPoint(unitToPage, u, v))
      if (projected.every(Boolean)) {
        corners = projected as [number, number][]
      }
    }
  }

  return { ...source, corners, rows, cols }
}

export interface LensTriangle {
  /** Clip vertices in canvas CSS pixels. */
  clip: [[number, number], [number, number], [number, number]]
  /** Canvas `setTransform` matrix mapping image pixels to canvas CSS pixels. */
  matrix: [number, number, number, number, number, number]
}

interface BoardLensOptions {
  source: ScanSource
  /** Canvas width in CSS pixels. */
  width: number
  /** Canvas height in CSS pixels. */
  height: number
  imageWidth: number
  imageHeight: number
  /** Subdivisions per side for the perspective mesh. */
  divisions?: number
}

function triangleCanvasMatrix(
  s0: [number, number],
  s1: [number, number],
  s2: [number, number],
  c0: [number, number],
  c1: [number, number],
  c2: [number, number],
): [number, number, number, number, number, number] | null {
  const ds1x = s1[0] - s0[0]
  const ds1y = s1[1] - s0[1]
  const ds2x = s2[0] - s0[0]
  const ds2y = s2[1] - s0[1]
  const det = ds1x * ds2y - ds1y * ds2x
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null

  const dc1x = c1[0] - c0[0]
  const dc1y = c1[1] - c0[1]
  const dc2x = c2[0] - c0[0]
  const dc2y = c2[1] - c0[1]

  const a = (dc1x * ds2y - dc2x * ds1y) / det
  const c = (dc2x * ds1x - dc1x * ds2x) / det
  const b = (dc1y * ds2y - dc2y * ds1y) / det
  const d = (dc2y * ds1x - dc1y * ds2x) / det
  const e = c0[0] - a * s0[0] - c * s0[1]
  const f = c0[1] - b * s0[0] - d * s0[1]
  return [a, b, c, d, e, f]
}

function expandTriangle(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  pad = 0.5,
): [[number, number], [number, number], [number, number]] {
  const cx = (p0[0] + p1[0] + p2[0]) / 3
  const cy = (p0[1] + p1[1] + p2[1]) / 3
  const push = ([x, y]: [number, number]): [number, number] => {
    const dx = x - cx
    const dy = y - cy
    const len = Math.hypot(dx, dy)
    return len > 0 ? [x + (dx / len) * pad, y + (dy / len) * pad] : [x, y]
  }
  return [push(p0), push(p1), push(p2)]
}

/**
 * Splits a photographed crossword quad into a triangle mesh so Canvas 2D can
 * draw the whole board upright with perspective correction.
 */
export function boardLensTriangles({
  source,
  width,
  height,
  imageWidth,
  imageHeight,
  divisions = 6,
}: BoardLensOptions): LensTriangle[] {
  if (!(width > 0) || !(height > 0) || !(imageWidth > 0) || !(imageHeight > 0)) return []
  if (source.corners.length < 4 || !(divisions >= 1)) return []

  let unitToPage = homographyCache.get(source.corners)
  if (unitToPage === undefined) {
    unitToPage = perspectiveTransform([[0, 0], [1, 0], [1, 1], [0, 1]], source.corners)
    homographyCache.set(source.corners, unitToPage)
  }
  if (!unitToPage) return []

  const n = Math.round(divisions)
  const sourceGrid: [number, number][][] = []
  const canvasGrid: [number, number][][] = []

  for (let row = 0; row <= n; row++) {
    const v = row / n
    const sourceRow: [number, number][] = []
    const canvasRow: [number, number][] = []
    for (let col = 0; col <= n; col++) {
      const u = col / n
      const projected = projectPoint(unitToPage, u, v)
      if (!projected) return []
      sourceRow.push([projected[0] * imageWidth, projected[1] * imageHeight])
      canvasRow.push([u * width, v * height])
    }
    sourceGrid.push(sourceRow)
    canvasGrid.push(canvasRow)
  }

  const triangles: LensTriangle[] = []
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const s00 = sourceGrid[row]![col]!
      const s10 = sourceGrid[row]![col + 1]!
      const s11 = sourceGrid[row + 1]![col + 1]!
      const s01 = sourceGrid[row + 1]![col]!
      const c00 = canvasGrid[row]![col]!
      const c10 = canvasGrid[row]![col + 1]!
      const c11 = canvasGrid[row + 1]![col + 1]!
      const c01 = canvasGrid[row + 1]![col]!

      const first = triangleCanvasMatrix(s00, s10, s01, c00, c10, c01)
      if (first) triangles.push({ clip: expandTriangle(c00, c10, c01), matrix: first })
      const second = triangleCanvasMatrix(s11, s01, s10, c11, c01, c10)
      if (second) triangles.push({ clip: expandTriangle(c11, c01, c10), matrix: second })
    }
  }
  return triangles
}

/** Where a canvas point lands on the photographed page, in image pixels. */
export function patchSourcePoint(transform: PatchTransform, x: number, y: number): [number, number] {
  return [
    transform.a * x + transform.b * y + transform.e,
    transform.c * x + transform.d * y + transform.f,
  ]
}

/**
 * The same patch as a canvas transform, in `setTransform` argument order, which
 * maps image pixels to canvas pixels. `drawImage` draws in image space, so the
 * canvas needs the inverse of the mapping the patch was built from.
 */
export function patchCanvasMatrix(transform: PatchTransform): [number, number, number, number, number, number] | null {
  const { a, b, c, d, e, f } = transform
  const determinant = a * d - b * c
  if (!determinant) return null

  return [
    d / determinant,
    -c / determinant,
    -b / determinant,
    a / determinant,
    (b * f - d * e) / determinant,
    (c * e - a * f) / determinant,
  ]
}
