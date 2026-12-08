import type { ScanSource } from '#shared/types/grid'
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
