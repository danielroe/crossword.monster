import type { Mat3, Point } from './geometry'
import { applyHomography, invert, perspectiveTransform } from './geometry'
import type { DetectedGrid } from './grid'
import type { GrayImage } from './image'
import { boxBlur, close, divide, warpPerspective } from './image'

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Ways to split the page around the grid for OCR: whole, columns first
 * (left, above, below, right) or bands first (above, left, right, below).
 * Text spanning the grid's width or height survives only some of them.
 */
export type Partition = 'page' | 'columns' | 'bands'

export interface ClueSheet {
  image: GrayImage
  partitions: Partial<Record<Partition, Rect[]>>
  /** Where the grid sits on the warped page, when there is one. */
  grid?: Rect
  /** Homography mapping rectified page pixels back to the decoded source image. */
  sourceFromTarget: Mat3
}

const MAX_SIZE = 4000
const MIN_WIDTH = 2000

/**
 * Prepares the page for reading clues. With a grid, the whole image is
 * warped so the grid is an axis-aligned rectangle (the clues share its
 * plane) and the grid itself is blanked out.
 */
export function prepareClueSheet(gray: GrayImage, grid: DetectedGrid | null): ClueSheet {
  if (!grid) {
    const { image, sourceFromTarget } = upscale(gray)
    return { image, partitions: { page: [{ left: 0, top: 0, width: image.width, height: image.height }] }, sourceFromTarget }
  }
  const { image, gridRect, grid: placed, sourceFromTarget } = rectify(gray, grid)
  return { image, partitions: partitionsAround(image.width, image.height, gridRect), grid: placed, sourceFromTarget }
}

function upscale(gray: GrayImage) {
  const s = Math.max(1, MIN_WIDTH / gray.width)
  const sourceFromTarget: Mat3 = [1 / s, 0, 0, 0, 1 / s, 0, 0, 0, 1]
  if (s === 1) return { image: gray, sourceFromTarget }
  return { image: warpPerspective(gray, sourceFromTarget, Math.round(gray.width * s), Math.round(gray.height * s)), sourceFromTarget }
}

function rectify(gray: GrayImage, grid: DetectedGrid) {
  const [tl, tr, br, bl] = grid.corners
  const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const w = (dist(tl, tr) + dist(bl, br)) / 2
  const h = (dist(tl, bl) + dist(tr, br)) / 2
  const m = perspectiveTransform(grid.corners, [[0, 0], [w, 0], [w, h], [0, h]])!

  const xs: number[] = []
  const ys: number[] = []
  for (const [x, y] of [[0, 0], [gray.width, 0], [gray.width, gray.height], [0, gray.height]] as Point[]) {
    if (m[6] * x + m[7] * y + m[8] <= 0) {
      xs.push(-Infinity, Infinity)
      ys.push(-Infinity, Infinity)
      continue
    }
    const [u, v] = applyHomography(m, [x, y])
    xs.push(u)
    ys.push(v)
  }
  const x0 = Math.max(-3 * w, Math.min(...xs))
  const x1 = Math.min(4 * w, Math.max(...xs))
  const y0 = Math.max(-3 * h, Math.min(...ys))
  const y1 = Math.min(4 * h, Math.max(...ys))
  const s = Math.min(MAX_SIZE / Math.max(x1 - x0, y1 - y0), Math.max(1, MIN_WIDTH / (x1 - x0)))
  const targetFromSource: Mat3 = [
    s * (m[0] - x0 * m[6]), s * (m[1] - x0 * m[7]), s * (m[2] - x0 * m[8]),
    s * (m[3] - y0 * m[6]), s * (m[4] - y0 * m[7]), s * (m[5] - y0 * m[8]),
    m[6], m[7], m[8],
  ]
  const W = Math.round((x1 - x0) * s)
  const H = Math.round((y1 - y0) * s)
  const sourceFromTarget = invert(targetFromSource)!
  const image = warpPerspective(gray, sourceFromTarget, W, H, 255)

  const pad = 0.1 * (w / grid.cols) * s
  const gridRect = { x0: -x0 * s - pad, y0: -y0 * s - pad, x1: (w - x0) * s + pad, y1: (h - y0) * s + pad }
  for (let y = Math.max(0, Math.round(gridRect.y0)); y < Math.min(H, Math.round(gridRect.y1)); y++) {
    image.data.fill(255, y * W + Math.max(0, Math.round(gridRect.x0)), y * W + Math.min(W, Math.round(gridRect.x1)))
  }
  return { image, gridRect, grid: { left: -x0 * s, top: -y0 * s, width: w * s, height: h * s }, sourceFromTarget }
}

function partitionsAround(W: number, H: number, g: { x0: number, y0: number, x1: number, y1: number }): ClueSheet['partitions'] {
  const x0 = Math.max(0, Math.round(g.x0))
  const x1 = Math.min(W, Math.round(g.x1))
  const y0 = Math.max(0, Math.round(g.y0))
  const y1 = Math.min(H, Math.round(g.y1))
  const minSize = 0.05 * Math.min(x1 - x0, y1 - y0)
  const rect = (l: number, t: number, r: number, b: number): Rect => ({ left: l, top: t, width: r - l, height: b - t })
  const keep = (rects: Rect[]) => rects.filter(r => r.width > minSize && r.height > minSize)
  return {
    page: [rect(0, 0, W, H)],
    columns: keep([rect(0, 0, x0, H), rect(x0, 0, x1, y0), rect(x0, y1, x1, H), rect(x1, 0, W, H)]),
    bands: keep([rect(0, 0, W, y0), rect(0, y0, x0, y1), rect(x1, y0, W, y1), rect(0, y1, W, H)]),
  }
}

/** Divides out paper tone and lighting, leaving dark text on white. */
export function flattenBackground(gray: GrayImage): GrayImage {
  const k = Math.round(gray.width / 60) | 1
  const b = Math.round(k * 0.37) | 1
  return divide(gray, boxBlur(boxBlur(close(gray, k), b), b))
}
