export type Point = [x: number, y: number]

/** Corners in the order top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point]

/** Row-major 3x3 matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number]

export function solveLinear(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length
  const a = matrix.map((row, i) => [...row, rhs[i]!])
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(a[r]![col]!) > Math.abs(a[pivot]![col]!)) pivot = r
    }
    if (Math.abs(a[pivot]![col]!) < 1e-12) return null
    ;[a[col], a[pivot]] = [a[pivot]!, a[col]!]
    const row = a[col]!
    for (let r = 0; r < n; r++) {
      if (r === col) continue
      const target = a[r]!
      const f = target[col]! / row[col]!
      if (f === 0) continue
      for (let c = col; c <= n; c++) target[c]! -= f * row[c]!
    }
  }
  return a.map((row, i) => row[n]! / row[i]!)
}

export function applyHomography(m: Mat3, [x, y]: Point): Point {
  const w = m[6] * x + m[7] * y + m[8]
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]
}

export function multiply(a: Mat3, b: Mat3): Mat3 {
  const out = Array.from({ length: 9 }, () => 0) as Mat3
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!
    }
  }
  return out
}

export function invert(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h
  const B = -(d * i - f * g)
  const C = d * h - e * g
  const det = a * A + b * B + c * C
  if (Math.abs(det) < 1e-12) return null
  return [
    A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
    C / det, -(a * h - b * g) / det, (a * e - b * d) / det,
  ]
}

/** Exact homography taking four `source` points to four `target` points. */
export function perspectiveTransform(source: Point[], target: Point[]): Mat3 | null {
  const rows: number[][] = []
  const rhs: number[] = []
  for (let k = 0; k < 4; k++) {
    const [x, y] = source[k]!
    const [u, v] = target[k]!
    rows.push([x, y, 1, 0, 0, 0, -x * u, -y * u])
    rhs.push(u)
    rows.push([0, 0, 0, x, y, 1, -x * v, -y * v])
    rhs.push(v)
  }
  const h = solveLinear(rows, rhs)
  return h ? [...h, 1] as Mat3 : null
}

function normalisingTransform(points: Point[]): Mat3 {
  let cx = 0
  let cy = 0
  for (const [x, y] of points) {
    cx += x
    cy += y
  }
  cx /= points.length
  cy /= points.length
  let spread = 0
  for (const [x, y] of points) spread += Math.hypot(x - cx, y - cy)
  const s = Math.SQRT2 / Math.max(1e-9, spread / points.length)
  return [s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1]
}

/** Least-squares homography over all point pairs. */
export function fitHomography(source: Point[], target: Point[]): Mat3 | null {
  if (source.length < 4) return null
  const ts = normalisingTransform(source)
  const tt = normalisingTransform(target)
  const ata = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => 0))
  const atb = Array.from({ length: 8 }, () => 0)
  const accumulate = (row: number[], value: number) => {
    for (let i = 0; i < 8; i++) {
      atb[i]! += row[i]! * value
      for (let j = 0; j < 8; j++) ata[i]![j]! += row[i]! * row[j]!
    }
  }
  for (let k = 0; k < source.length; k++) {
    const [x, y] = applyHomography(ts, source[k]!)
    const [u, v] = applyHomography(tt, target[k]!)
    accumulate([x, y, 1, 0, 0, 0, -x * u, -y * u], u)
    accumulate([0, 0, 0, x, y, 1, -x * v, -y * v], v)
  }
  const h = solveLinear(ata, atb)
  const ttInverse = invert(tt)
  if (!h || !ttInverse) return null
  const m = multiply(multiply(ttInverse, [...h, 1] as Mat3), ts)
  return m.map(v => v / m[8]) as Mat3
}

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

/**
 * Robust homography: fits exact models to random four-point samples, keeps
 * the one with the most pairs within `threshold` (in target units), and
 * refines it by least squares over those inliers.
 */
export function ransacHomography(
  source: Point[],
  target: Point[],
  threshold: number,
  { maxIterations = 2000, confidence = 0.995, seed = 1 } = {},
): { homography: Mat3, inliers: boolean[] } | null {
  const n = source.length
  if (n < 4) return null
  const random = mulberry32(seed)
  const countInliers = (m: Mat3) => {
    const mask: boolean[] = []
    let count = 0
    for (let k = 0; k < n; k++) {
      const [u, v] = applyHomography(m, source[k]!)
      const ok = Math.hypot(u - target[k]![0], v - target[k]![1]) <= threshold
      mask.push(ok)
      if (ok) count++
    }
    return { mask, count }
  }

  let best: { mask: boolean[], count: number, model: Mat3 } | null = null
  let iterations = maxIterations
  for (let it = 0; it < iterations; it++) {
    const picks = new Set<number>()
    while (picks.size < 4) picks.add(Math.floor(random() * n))
    const idx = [...picks]
    const s = idx.map(i => source[i]!)
    const degenerate = [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]]
      .some(([a, b, c]) => Math.abs(cross(s[a!]!, s[b!]!, s[c!]!)) < 1e-6)
    if (degenerate) continue
    const model = perspectiveTransform(s, idx.map(i => target[i]!))
    if (!model) continue
    const { mask, count } = countInliers(model)
    if (!best || count > best.count) {
      best = { mask, count, model }
      const ratio = count / n
      if (ratio >= 1) break
      const needed = Math.log(1 - confidence) / Math.log(1 - ratio ** 4)
      if (Number.isFinite(needed)) iterations = Math.min(iterations, Math.ceil(needed))
    }
  }
  if (!best || best.count < 4) return null
  const refined = fitHomography(
    source.filter((_, k) => best.mask[k]),
    target.filter((_, k) => best.mask[k]),
  )
  return { homography: refined ?? best.model, inliers: best.mask }
}

/** Convex hull by monotone chain, counter-clockwise in image coordinates. */
export function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (sorted.length < 3) return sorted
  const lower: Point[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Point[] = []
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]!
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

export function polygonArea(polygon: Point[]): number {
  let sum = 0
  for (let i = 0; i < polygon.length; i++) {
    const [x0, y0] = polygon[i]!
    const [x1, y1] = polygon[(i + 1) % polygon.length]!
    sum += x0 * y1 - x1 * y0
  }
  return Math.abs(sum) / 2
}

export function perimeter(polygon: Point[]): number {
  let sum = 0
  for (let i = 0; i < polygon.length; i++) {
    const [x0, y0] = polygon[i]!
    const [x1, y1] = polygon[(i + 1) % polygon.length]!
    sum += Math.hypot(x1 - x0, y1 - y0)
  }
  return sum
}

/** Smallest enclosing rectangle of a convex hull, at any rotation. */
export function minAreaRect(hull: Point[]): { width: number, height: number, center: Point } {
  if (hull.length < 3) {
    const xs = hull.map(p => p[0])
    const ys = hull.map(p => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    return { width: x1 - x0, height: y1 - y0, center: [(x0 + x1) / 2, (y0 + y1) / 2] }
  }
  let best = { width: 0, height: 0, area: Infinity, center: [0, 0] as Point }
  for (let i = 0; i < hull.length; i++) {
    const [x0, y0] = hull[i]!
    const [x1, y1] = hull[(i + 1) % hull.length]!
    const len = Math.hypot(x1 - x0, y1 - y0)
    if (len === 0) continue
    const ux = (x1 - x0) / len
    const uy = (y1 - y0) / len
    let minU = Infinity
    let maxU = -Infinity
    let minV = Infinity
    let maxV = -Infinity
    for (const [x, y] of hull) {
      const u = x * ux + y * uy
      const v = -x * uy + y * ux
      minU = Math.min(minU, u)
      maxU = Math.max(maxU, u)
      minV = Math.min(minV, v)
      maxV = Math.max(maxV, v)
    }
    const area = (maxU - minU) * (maxV - minV)
    if (area < best.area) {
      const cu = (minU + maxU) / 2
      const cv = (minV + maxV) / 2
      best = { width: maxU - minU, height: maxV - minV, area, center: [cu * ux - cv * uy, cu * uy + cv * ux] }
    }
  }
  return { width: best.width, height: best.height, center: best.center }
}

function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = Math.hypot(dx, dy)
  if (len === 0) return Math.hypot(p[0] - a[0], p[1] - a[1])
  return Math.abs(dx * (a[1] - p[1]) - dy * (a[0] - p[0])) / len
}

function simplifyChain(chain: Point[], epsilon: number): Point[] {
  const keep = new Uint8Array(chain.length)
  keep[0] = 1
  keep[chain.length - 1] = 1
  const stack: [number, number][] = [[0, chain.length - 1]]
  while (stack.length) {
    const [start, end] = stack.pop()!
    let worst = -1
    let index = -1
    for (let i = start + 1; i < end; i++) {
      const d = segmentDistance(chain[i]!, chain[start]!, chain[end]!)
      if (d > worst) {
        worst = d
        index = i
      }
    }
    if (index >= 0 && worst > epsilon) {
      keep[index] = 1
      stack.push([start, index], [index, end])
    }
  }
  return chain.filter((_, i) => keep[i])
}

/** Douglas-Peucker simplification of a closed polygon. */
export function approxPolygon(polygon: Point[], epsilon: number): Point[] {
  const n = polygon.length
  if (n < 4) return polygon
  const farthestFrom = (i: number) => {
    let best = i
    let dist = -1
    for (let j = 0; j < n; j++) {
      const d = Math.hypot(polygon[j]![0] - polygon[i]![0], polygon[j]![1] - polygon[i]![1])
      if (d > dist) {
        dist = d
        best = j
      }
    }
    return best
  }
  const a = farthestFrom(0)
  const b = farthestFrom(a)
  const walk = (from: number, to: number) => {
    const chain: Point[] = []
    for (let i = from; ; i = (i + 1) % n) {
      chain.push(polygon[i]!)
      if (i === to) break
    }
    return chain
  }
  const first = simplifyChain(walk(a, b), epsilon)
  const second = simplifyChain(walk(b, a), epsilon)
  return first.slice(0, -1).concat(second.slice(0, -1))
}

export function orderCorners(points: Point[]): Quad {
  const bySum = [...points].sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]))
  const byDiff = [...points].sort((a, b) => (a[0] - a[1]) - (b[0] - b[1]))
  return [bySum[0]!, byDiff.at(-1)!, bySum.at(-1)!, byDiff[0]!]
}
