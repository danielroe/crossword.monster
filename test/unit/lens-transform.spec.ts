import { describe, expect, it } from 'vitest'
import type { ScanSource } from '../../shared/types/grid'
import { cellPatchTransform, patchCanvasMatrix, patchSourcePoint } from '../../app/utils/lens-transform'

const square: ScanSource = {
  corners: [[0, 0], [1, 0], [1, 1], [0, 1]],
  rows: 11,
  cols: 11,
}

// A page photographed at an angle: corner top-left, top-right, bottom-right, bottom-left.
const sheared: ScanSource = {
  corners: [[120, 40], [880, 190], [820, 940], [70, 810]],
  rows: 15,
  cols: 15,
}

const toCanvas = (matrix: [number, number, number, number, number, number], x: number, y: number) => {
  const [a, b, c, d, e, f] = matrix
  return [a * x + c * y + e, b * x + d * y + f]
}

describe('cellPatchTransform', () => {
  it('should centre the lens on the middle of the cell', () => {
    const transform = cellPatchTransform({ source: square, row: 5, col: 2, size: 140, imageWidth: 1100, imageHeight: 1100 })!

    expect(patchSourcePoint(transform, 70, 70)).toEqual([250, 550])
  })

  it('should fit the requested number of cells across the lens', () => {
    const three = cellPatchTransform({ source: square, row: 5, col: 2, size: 140, imageWidth: 1100, imageHeight: 1100, cellsAcross: 3 })!
    const two = cellPatchTransform({ source: square, row: 5, col: 2, size: 140, imageWidth: 1100, imageHeight: 1100, cellsAcross: 2 })!

    const span = (transform: ReturnType<typeof cellPatchTransform>) => patchSourcePoint(transform!, 140, 70)[0] - patchSourcePoint(transform!, 0, 70)[0]
    expect(span(three)).toBeCloseTo(3 * 100, 6)
    expect(span(two)).toBeCloseTo(2 * 100, 6)
  })

  it('should follow the photographed page at an angle', () => {
    const transform = cellPatchTransform({ source: sheared, row: 6, col: 4, size: 136, imageWidth: 1000, imageHeight: 1000 })!

    expect(transform.b).not.toBeCloseTo(0, 3)
    expect(transform.c).not.toBeCloseTo(0, 3)
  })

  it('should keep the cell upright when the photographed page is turned', () => {
    const turned: ScanSource = {
      corners: [[1, 0], [1, 1], [0, 1], [0, 0]],
      rows: 11,
      cols: 11,
    }
    const transform = cellPatchTransform({ source: turned, row: 5, col: 2, size: 140, imageWidth: 1100, imageHeight: 1100 })!

    const acrossLeft = patchSourcePoint(transform, 20, 70)
    const acrossRight = patchSourcePoint(transform, 120, 70)
    expect(acrossRight[1]).toBeGreaterThan(acrossLeft[1])

    const downTop = patchSourcePoint(transform, 70, 20)
    const downBottom = patchSourcePoint(transform, 70, 120)
    expect(downBottom[0]).toBeLessThan(downTop[0])
  })

  it('should refuse a degenerate grid or an out of range cell', () => {
    expect(cellPatchTransform({ source: square, row: 5, col: 2, size: 0, imageWidth: 1100, imageHeight: 1100 })).toBeNull()
    expect(cellPatchTransform({ source: square, row: 11, col: 2, size: 140, imageWidth: 1100, imageHeight: 1100 })).toBeNull()
    expect(cellPatchTransform({
      source: { ...square, corners: [[0, 0], [0, 0], [0, 0], [0, 0]] },
      row: 1,
      col: 1,
      size: 140,
      imageWidth: 1100,
      imageHeight: 1100,
    })).toBeNull()
  })
})

describe('patchCanvasMatrix', () => {
  it('should map the middle of the cell back to the middle of the canvas', () => {
    const transform = cellPatchTransform({ source: square, row: 5, col: 2, size: 140, imageWidth: 1100, imageHeight: 1100 })!
    const matrix = patchCanvasMatrix(transform)!

    const [canvasX, canvasY] = toCanvas(matrix, 250, 550)
    expect(canvasX).toBeCloseTo(70, 6)
    expect(canvasY).toBeCloseTo(70, 6)
  })

  it('should invert a turned and sheared patch at every corner of the canvas', () => {
    const transform = cellPatchTransform({ source: sheared, row: 6, col: 4, size: 136, imageWidth: 1000, imageHeight: 1000 })!
    const matrix = patchCanvasMatrix(transform)!

    for (const point of [[0, 0], [136, 0], [136, 136], [0, 136], [57, 121]] as [number, number][]) {
      const [sourceX, sourceY] = patchSourcePoint(transform, point[0], point[1])
      const [canvasX, canvasY] = toCanvas(matrix, sourceX, sourceY)
      expect(canvasX).toBeCloseTo(point[0], 6)
      expect(canvasY).toBeCloseTo(point[1], 6)
    }
  })

  it('should refuse to invert a collapsed patch', () => {
    expect(patchCanvasMatrix({ a: 0, b: 0, c: 0, d: 0, e: 10, f: 10 })).toBeNull()
  })
})
