import { labelComponents, outerContour } from './components'
import type { Labelling } from './components'
import type { Mat3, Point, Quad } from './geometry'
import {
  applyHomography,
  approxPolygon,
  convexHull,
  invert,
  minAreaRect,
  orderCorners,
  perimeter,
  perspectiveTransform,
  polygonArea,
  ransacHomography,
} from './geometry'
import type { GrayImage } from './image'
import { adaptiveThreshold, blur3, open, resizeArea, warpPerspective } from './image'

export interface DetectedCell {
  isBlack: boolean
  /** Cell brightness relative to nearby white cells. */
  darkness: number
  /** Distance from the black/white threshold: small values are uncertain. */
  margin: number
  /** Flipped to restore rotational symmetry. */
  repaired: boolean
}

export interface DetectedGrid {
  /** Outer grid corners in source image pixels. */
  corners: Quad
  rows: number
  cols: number
  cells: DetectedCell[][]
  /** Strength of the line periodicity that fixed the cell counts. */
  score: number
  /** Gap between black and white cell brightness, relative to white. */
  separation: number
  /** Share of cells matching their 180 degree counterpart. */
  symmetry: number
  repaired: number
}

const ANALYSIS_SIZE = 1200

/**
 * Minimum brightness gap between black and white cells, relative to white.
 * Grids without solid black cells (barred grids, art-backed grids) fall below it.
 */
const MIN_SEPARATION = 0.45

/** Minimum contrast between grid lines and cell centres; text-filled cells fall below it. */
const MIN_SCORE = 0.4

/**
 * Finds a blocked crossword grid in a greyscale image and reads its
 * dimensions and black cells. Returns `null` when no grid is found.
 */
export function detectGrid(image: GrayImage, { maxDim = 1600 } = {}): DetectedGrid | null {
  const scale = Math.min(1, maxDim / Math.max(image.width, image.height))
  const gray = scale < 1
    ? resizeArea(image, Math.round(image.width * scale), Math.round(image.height * scale))
    : image

  const opened = open(gray, Math.max(3, Math.round(Math.min(gray.width, gray.height) / 200)))
  const candidates = [...findLatticeQuads(gray), ...findLatticeQuads(opened), ...findFrameQuads(gray)]
  const results = candidates
    .map(c => analyseQuad(gray, c))
    .filter((r): r is DetectedGrid => !!r && r.score > MIN_SCORE)
  const top = Math.max(0, ...results.map(r => r.score))
  const best = results
    .filter(r => r.score >= top * 0.85)
    .sort((a, b) => b.rows * b.cols - a.rows * a.cols)[0]
  if (!best) return null
  best.corners = best.corners.map(([x, y]) => [x / scale, y / scale]) as Quad
  return best
}

const oddAtLeast = (n: number, min: number) => {
  const v = Math.max(min, n)
  return v % 2 ? v : v + 1
}

const median = (values: number[]) => [...values].sort((p, q) => p - q)[Math.floor(values.length / 2)]!

function outline(labelling: Labelling, index: number) {
  const contour = outerContour(labelling, labelling.components[index]!)
  return { area: polygonArea(contour), hull: convexHull(contour) }
}

function hullToQuad(hull: Point[]): Quad | null {
  const length = perimeter(hull)
  for (let eps = 0.01; eps <= 0.1; eps += 0.01) {
    const approx = approxPolygon(hull, eps * length)
    if (approx.length === 4) return orderCorners(approx)
  }
  return null
}

function quadDistance(a: Quad, b: Quad) {
  return Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i]![0], p[1] - b[i]![1])))
}

interface Candidate {
  corners: Quad
  /** Cell counts already known from the way the candidate was found. */
  rows?: number
  cols?: number
}

/** Grids with a visible outline: large dark regions, and large light regions enclosed by them. */
function findFrameQuads(gray: GrayImage): Candidate[] {
  const minSide = Math.min(gray.width, gray.height)
  const block = oddAtLeast(Math.round(minSide / 40), 11)
  const bin = adaptiveThreshold(blur3(gray), block, 8, 'dark')
  const minArea = (minSide * 0.25) ** 2
  const found: { quad: Quad, area: number }[] = []
  for (const [labelling, holesOnly] of [[labelComponents(bin, 1, 8), false], [labelComponents(bin, 0, 4), true]] as const) {
    labelling.components.forEach((c, index) => {
      if (holesOnly && c.touchesBorder) return
      if ((c.maxX - c.minX) * (c.maxY - c.minY) < minArea) return
      const { area, hull } = outline(labelling, index)
      if (area < minArea) return
      const quad = hullToQuad(hull)
      if (quad) found.push({ quad, area })
    })
  }
  found.sort((a, b) => b.area - a.area)
  const unique: Quad[] = []
  for (const f of found) {
    if (!unique.some(u => quadDistance(u, f.quad) < minSide * 0.02)) unique.push(f.quad)
    if (unique.length >= 8) break
  }
  return unique.map(corners => ({ corners }))
}

interface Blob {
  id: number
  x: number
  y: number
  /** Side length of a square of the same area. */
  s: number
}

interface LatticeBlob extends Blob {
  i: number
  j: number
}

/**
 * Grids found through their cells: square light blobs of a common size,
 * joined into an integer lattice and mapped back to the image with a
 * homography. Needs no visible outer frame.
 */
function findLatticeQuads(gray: GrayImage): Candidate[] {
  const minSide = Math.min(gray.width, gray.height)
  const block = oddAtLeast(Math.round(minSide / 40), 11)
  const labelling = labelComponents(adaptiveThreshold(gray, block, 8, 'light'), 1, 8)
  const minA = (minSide / 60) ** 2
  const maxA = (minSide / 3) ** 2
  const minEdge = minSide / 60
  const blobs: Blob[] = []
  labelling.components.forEach((c, index) => {
    const bw = c.maxX - c.minX
    const bh = c.maxY - c.minY
    if (bw < minEdge * 0.7 || bh < minEdge * 0.7 || bw * bh > maxA * 2) return
    const { area, hull } = outline(labelling, index)
    if (area <= minA || area >= maxA) return
    const rect = minAreaRect(hull)
    const fill = area / (rect.width * rect.height)
    const aspect = rect.width / rect.height
    if (fill > 0.8 && aspect > 0.6 && aspect < 1.6) {
      blobs.push({ id: blobs.length, x: rect.center[0], y: rect.center[1], s: Math.sqrt(area) })
    }
  })
  if (blobs.length < 9) return []

  const groups = latticeComponents(blobs).filter(c => c.length >= 12).sort((a, b) => b.length - a.length)
  const used = new Set<number>()
  const quads: Candidate[] = []
  for (const group of groups) {
    if (group.some(b => used.has(b.id))) continue
    const grown = growLattice(group, blobs)
    if (!grown) continue
    for (const b of grown.coords) used.add(b.id)
    quads.push(grown.candidate)
  }
  return quads
}

function growLattice(group: LatticeBlob[], blobs: Blob[]) {
  let coords = group
  let fit: ReturnType<typeof fitLatticeQuad> = null
  for (let iter = 0; iter < 4; iter++) {
    fit = fitLatticeQuad(coords)
    if (!fit) return null
    const size = median(coords.map(c => c.s))
    const candidates: LatticeBlob[] = []
    for (const b of blobs) {
      if (b.s < size * 0.8 || b.s > size * 1.25) continue
      const [fi, fj] = applyHomography(fit.inverse, [b.x, b.y])
      const i = Math.round(fi)
      const j = Math.round(fj)
      if (Math.hypot(fi - i, fj - j) < 0.15) candidates.push({ ...b, i, j })
    }
    const placed = new Map(coords.map(c => [`${c.i},${c.j}`, c]))
    const near = (i: number, j: number) => {
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          if (placed.has(`${i + di},${j + dj}`)) return true
        }
      }
      return false
    }
    for (let changed = true; changed;) {
      changed = false
      for (const c of candidates) {
        const key = `${c.i},${c.j}`
        if (placed.has(key) || !near(c.i, c.j)) continue
        placed.set(key, c)
        changed = true
      }
    }
    const next = [...placed.values()]
    if (next.length <= coords.length && iter > 0) break
    coords = next
  }
  return fit && { candidate: fit.candidate, coords }
}

function fitLatticeQuad(coords: LatticeBlob[]): { candidate: Candidate, inverse: Mat3 } | null {
  const size = median(coords.map(c => c.s))
  const fit = ransacHomography(
    coords.map(c => [c.i, c.j]),
    coords.map(c => [c.x, c.y]),
    size * 0.25,
  )
  if (!fit) return null
  const inverse = invert(fit.homography)
  if (!inverse) return null
  const inliers = coords.filter((_, k) => fit.inliers[k])
  const is = inliers.map(c => c.i)
  const js = inliers.map(c => c.j)
  const i0 = Math.min(...is) - 0.5
  const i1 = Math.max(...is) + 0.5
  const j0 = Math.min(...js) - 0.5
  const j1 = Math.max(...js) + 0.5
  const h = fit.homography
  return {
    candidate: {
      corners: [applyHomography(h, [i0, j0]), applyHomography(h, [i1, j0]), applyHomography(h, [i1, j1]), applyHomography(h, [i0, j1])],
      rows: j1 - j0,
      cols: i1 - i0,
    },
    inverse,
  }
}

/**
 * Groups blobs into connected lattices: neighbours must be one pitch away
 * along the local axes and of similar size. Adjacent cells share a grid
 * line, so the pitch is barely more than the cell size.
 */
function latticeComponents(blobs: Blob[]): LatticeBlob[][] {
  const seen = new Set<Blob>()
  const groups: LatticeBlob[][] = []
  const similar = (a: Blob, b: Blob) => b.s > a.s * 0.8 && b.s < a.s * 1.25
  for (const seed of blobs) {
    if (seen.has(seed)) continue
    const near = blobs
      .filter(b => b !== seed && !seen.has(b) && similar(seed, b))
      .map(b => ({ b, d: Math.hypot(b.x - seed.x, b.y - seed.y) }))
      .filter(({ d }) => d > seed.s * 0.9 && d < seed.s * 1.4)
    if (near.length < 2) continue
    let u = near
      .map(({ b }): Point => [b.x - seed.x, b.y - seed.y])
      .reduce((a, b) => (Math.abs(b[1] / b[0]) < Math.abs(a[1] / a[0]) ? b : a))
    if (Math.abs(u[1]) > Math.abs(u[0])) u = [-u[1], u[0]]
    if (u[0] < 0) u = [-u[0], -u[1]]
    const v: Point = [-u[1], u[0]]

    const group: LatticeBlob[] = [{ ...seed, i: 0, j: 0 }]
    const state = new Map<Blob, { i: number, j: number, u: Point, v: Point }>([[seed, { i: 0, j: 0, u, v }]])
    seen.add(seed)
    const queue = [seed]
    while (queue.length) {
      const b = queue.shift()!
      const st = state.get(b)!
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const px = b.x + di * st.u[0] + dj * st.v[0]
        const py = b.y + di * st.u[1] + dj * st.v[1]
        let hit: Blob | null = null
        let hd = b.s * 0.2
        for (const o of blobs) {
          if (seen.has(o) || !similar(b, o)) continue
          const d = Math.hypot(o.x - px, o.y - py)
          if (d < hd) {
            hd = d
            hit = o
          }
        }
        if (!hit) continue
        const nu: Point = di ? [(hit.x - b.x) / di, (hit.y - b.y) / di] : st.u
        const nv: Point = dj ? [(hit.x - b.x) / dj, (hit.y - b.y) / dj] : st.v
        state.set(hit, { i: st.i + di, j: st.j + dj, u: nu, v: nv })
        seen.add(hit)
        group.push({ ...hit, i: st.i + di, j: st.j + dj })
        queue.push(hit)
      }
    }
    groups.push(group)
  }
  return groups
}

function analyseQuad(gray: GrayImage, { corners, ...expected }: Candidate): DetectedGrid | null {
  const [tl, tr, br, bl] = corners
  const w = Math.max(Math.hypot(tr[0] - tl[0], tr[1] - tl[1]), Math.hypot(br[0] - bl[0], br[1] - bl[1]))
  const h = Math.max(Math.hypot(bl[0] - tl[0], bl[1] - tl[1]), Math.hypot(br[0] - tr[0], br[1] - tr[1]))
  const k = ANALYSIS_SIZE / Math.max(w, h)
  const W = Math.round(w * k)
  const H = Math.round(h * k)
  if (!(W > 0 && H > 0)) return null
  const sourceFromTarget = perspectiveTransform([[0, 0], [W, 0], [W, H], [0, H]], corners)
  if (!sourceFromTarget) return null
  const warped = warpPerspective(gray, sourceFromTarget, W, H)

  const bin = adaptiveThreshold(warped, 25, 10, 'dark').data
  const colProfile = new Float32Array(W)
  const rowProfile = new Float32Array(H)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = bin[y * W + x]!
      colProfile[x]! += v
      rowProfile[y]! += v
    }
  }
  for (let x = 0; x < W; x++) colProfile[x]! /= H
  for (let y = 0; y < H; y++) rowProfile[y]! /= W

  const cols = estimatePeriod(colProfile)
  const rows = estimatePeriod(rowProfile)
  if (!cols || !rows) return null
  if ((expected.cols && cols.n !== expected.cols) || (expected.rows && rows.n !== expected.rows)) return null
  const aspect = (W / cols.n) / (H / rows.n)
  if (aspect < 0.75 || aspect > 1.33) return null

  const classified = classifyCells(warped, refineLines(colProfile, cols.n), refineLines(rowProfile, rows.n))
  if (!classified) return null
  return {
    corners,
    rows: rows.n,
    cols: cols.n,
    score: Math.min(cols.score, rows.score),
    ...classified,
  }
}

function windowMax(p: Float32Array, i: number, w: number) {
  let m = 0
  for (let j = Math.max(0, i - w); j <= Math.min(p.length - 1, i + w); j++) m = Math.max(m, p[j]!)
  return m
}

function windowMean(p: Float32Array, i: number, w: number) {
  let s = 0
  let n = 0
  for (let j = Math.max(0, i - w); j <= Math.min(p.length - 1, i + w); j++) {
    s += p[j]!
    n++
  }
  return s / n
}

/**
 * Picks the line count whose evenly spaced positions sit on dark lines with
 * light cell centres between them. Among near-best counts the largest wins,
 * since multiples of the true pitch also score well.
 */
function estimatePeriod(profile: Float32Array, minN = 3, maxN = 35) {
  const L = profile.length
  const scores: { n: number, score: number }[] = []
  for (let n = minN; n <= maxN; n++) {
    const cell = L / n
    if (cell < 8) break
    const win = Math.max(1, Math.round(cell * 0.08))
    let line = 0
    let centre = 0
    for (let k = 1; k < n; k++) line += windowMax(profile, Math.round(k * cell), win)
    for (let k = 0; k < n; k++) centre += windowMean(profile, Math.round((k + 0.5) * cell), Math.round(cell * 0.15))
    scores.push({ n, score: line / (n - 1) - centre / n })
  }
  if (!scores.length) return null
  const best = Math.max(...scores.map(s => s.score))
  if (best < 0.15) return null
  return scores.filter(s => s.score >= best * 0.75).at(-1)!
}

function refineLines(profile: Float32Array, n: number) {
  const L = profile.length
  const cell = L / n
  const radius = Math.max(1, Math.round(cell * 0.2))
  const out: number[] = []
  for (let k = 0; k <= n; k++) {
    const p = Math.round(k * cell)
    let bestI = p
    let bestV = -1
    for (let i = Math.max(0, p - radius); i <= Math.min(L - 1, p + radius); i++) {
      if (profile[i]! > bestV) {
        bestV = profile[i]!
        bestI = i
      }
    }
    out.push(bestI)
  }
  return out
}

function classifyCells(warped: GrayImage, xs: number[], ys: number[]) {
  const rows = ys.length - 1
  const cols = xs.length - 1
  const { width: W, data: g } = warped
  const medians: number[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = xs[c]!
      const y0 = ys[r]!
      const cw = xs[c + 1]! - x0
      const ch = ys[r + 1]! - y0
      // lower right of the cell, clear of the clue number
      const sx0 = Math.round(x0 + cw * 0.35)
      const sx1 = Math.round(x0 + cw * 0.85)
      const sy0 = Math.round(y0 + ch * 0.4)
      const sy1 = Math.round(y0 + ch * 0.85)
      const samples: number[] = []
      for (let y = sy0; y < sy1; y++) {
        for (let x = sx0; x < sx1; x++) samples.push(g[y * W + x]!)
      }
      samples.sort((p, q) => p - q)
      medians.push(samples[Math.floor(samples.length / 2)] ?? 255)
    }
  }

  // compare each cell with the typical bright cell nearby, which cancels uneven lighting
  const values: number[] = []
  const R = 3
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const near: number[] = []
      for (let dr = -R; dr <= R; dr++) {
        for (let dc = -R; dc <= R; dc++) {
          const rr = r + dr
          const cc = c + dc
          if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) near.push(medians[rr * cols + cc]!)
        }
      }
      near.sort((p, q) => p - q)
      values.push(medians[r * cols + c]! / Math.max(1, near[Math.floor(near.length * 0.7)]!))
    }
  }

  const { threshold, separation } = otsu(values)
  if (separation < MIN_SEPARATION) return null
  const cells: DetectedCell[][] = []
  for (let r = 0; r < rows; r++) {
    const row: DetectedCell[] = []
    for (let c = 0; c < cols; c++) {
      const v = values[r * cols + c]!
      row.push({ isBlack: v < threshold, darkness: v, margin: Math.abs(v - threshold), repaired: false })
    }
    cells.push(row)
  }

  const opposite = (r: number, c: number) => cells[rows - 1 - r]![cols - 1 - c]!
  let matching = 0
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (cells[r]![c]!.isBlack === opposite(r, c).isBlack) matching++
    }
  }
  const symmetry = matching / (rows * cols)
  let repaired = 0
  if (symmetry >= 0.9 && symmetry < 1) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = cells[r]![c]!
        const b = opposite(r, c)
        if (a.isBlack !== b.isBlack && a.margin < b.margin) {
          a.isBlack = b.isBlack
          a.repaired = true
          repaired++
        }
      }
    }
  }
  return { cells, separation, symmetry, repaired }
}

/** Two-class split of 1D values maximising between-class variance. */
function otsu(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  const n = sorted.length
  const prefix = [0]
  for (const v of sorted) prefix.push(prefix.at(-1)! + v)
  let threshold = sorted[0]!
  let bestVar = -1
  let separation = 0
  for (let i = 1; i < n; i++) {
    const m0 = prefix[i]! / i
    const m1 = (prefix[n]! - prefix[i]!) / (n - i)
    const v = i * (n - i) * (m0 - m1) ** 2
    if (v > bestVar) {
      bestVar = v
      threshold = (sorted[i - 1]! + sorted[i]!) / 2
      separation = m1 - m0
    }
  }
  return { threshold, separation }
}
