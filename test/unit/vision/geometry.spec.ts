import { describe, expect, it } from 'vitest'
import type { Mat3, Point } from '../../../app/vision/geometry'
import {
  applyHomography,
  approxPolygon,
  convexHull,
  fitHomography,
  invert,
  minAreaRect,
  perspectiveTransform,
  ransacHomography,
} from '../../../app/vision/geometry'

const H: Mat3 = [1.2, 0.1, 30, -0.05, 0.9, 40, 0.0004, -0.0002, 1]

const expectClose = (actual: Point, expected: Point) => {
  expect(actual[0]).toBeCloseTo(expected[0], 6)
  expect(actual[1]).toBeCloseTo(expected[1], 6)
}

describe('homographies', () => {
  const source: Point[] = []
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) source.push([i * 50, j * 50])
  }
  const target = source.map(p => applyHomography(H, p))

  it('should reject collinear points', () => {
    expect(perspectiveTransform(source.slice(0, 4), target.slice(0, 4))).toBeNull()
  })

  it('should recover a transform from four points', () => {
    const corners = [0, 5, 35, 30]
    const exact = perspectiveTransform(corners.map(i => source[i]!), corners.map(i => target[i]!))!
    expectClose(applyHomography(exact, [123, 77]), applyHomography(H, [123, 77]))
  })

  it('should fit by least squares and invert', () => {
    const fit = fitHomography(source, target)!
    expectClose(applyHomography(invert(fit)!, applyHomography(fit, [10, 20])), [10, 20])
    expectClose(applyHomography(fit, [200, 100]), applyHomography(H, [200, 100]))
  })

  it('should ignore outliers', () => {
    const noisy = target.map((p, k): Point => (k % 7 === 3 ? [p[0] + 40, p[1] - 25] : p))
    const result = ransacHomography(source, noisy, 2)!
    expect(result.inliers.filter(x => !x)).toHaveLength(source.filter((_, k) => k % 7 === 3).length)
    expectClose(applyHomography(result.homography, [180, 220]), applyHomography(H, [180, 220]))
  })
})

describe('polygons', () => {
  const angle = 0.3
  const rotate = ([x, y]: Point): Point => [x * Math.cos(angle) - y * Math.sin(angle) + 100, x * Math.sin(angle) + y * Math.cos(angle) + 100]
  const outline: Point[] = []
  for (const edge of [(t: number): Point => [t, 0], (t: number): Point => [40, t], (t: number): Point => [40 - t, 40], (t: number): Point => [0, 40 - t]]) {
    for (let t = 0; t < 40; t++) outline.push(rotate(edge(t)))
  }

  it('should measure a rotated square', () => {
    const rect = minAreaRect(convexHull(outline))
    expect(rect.width).toBeCloseTo(40, 6)
    expect(rect.height).toBeCloseTo(40, 6)
    expectClose(rect.center, rotate([20, 20]))
  })

  it('should simplify an outline to its corners', () => {
    const bumpy = outline.map(([x, y], k): Point => [x + (k % 3) * 0.4, y - (k % 2) * 0.4])
    const corners = approxPolygon(bumpy, 2)
    expect(corners).toHaveLength(4)
    for (const corner of [[0, 0], [40, 0], [40, 40], [0, 40]] as Point[]) {
      expect(corners.some(c => Math.hypot(c[0] - rotate(corner)[0], c[1] - rotate(corner)[1]) < 1.5)).toBe(true)
    }
  })
})
