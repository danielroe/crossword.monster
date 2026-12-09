import { describe, expect, it } from 'vitest'
import type { ClueSource, ScanSource } from '../../shared/types/grid'
import { adjustScanSource, boardLensTriangles, buildClueSources, cluePatchTransform, patchCanvasMatrix, patchSourcePoint } from '../../app/utils/lens-transform'
import { applyHomography, perspectiveTransform } from '../../app/vision/geometry'

const square: ScanSource = {
  corners: [[0, 0], [1, 0], [1, 1], [0, 1]],
  rows: 11,
  cols: 11,
}

const sheared: ScanSource = {
  corners: [[120, 40], [880, 190], [820, 940], [70, 810]],
  rows: 15,
  cols: 15,
}

const toCanvas = (matrix: [number, number, number, number, number, number], x: number, y: number) => {
  const [a, b, c, d, e, f] = matrix
  return [a * x + c * y + e, b * x + d * y + f]
}

describe('patchCanvasMatrix', () => {
  it('should map the middle of a clue patch back to the middle of the canvas', () => {
    const clue: ClueSource = {
      corners: [[0.1, 0.2], [0.5, 0.2], [0.5, 0.3], [0.1, 0.3]],
      aspect: 4,
    }
    const transform = cluePatchTransform({ clue, width: 200, height: 50, imageWidth: 1000, imageHeight: 1000 })!
    const matrix = patchCanvasMatrix(transform)!

    const [canvasX, canvasY] = toCanvas(matrix, 300, 250)
    expect(canvasX).toBeCloseTo(100, 6)
    expect(canvasY).toBeCloseTo(25, 6)
  })

  it('should invert a turned and sheared patch at every corner of the canvas', () => {
    const clue: ClueSource = {
      corners: [[0.12, 0.04], [0.88, 0.19], [0.82, 0.94], [0.07, 0.81]],
      aspect: 1,
    }
    const transform = cluePatchTransform({ clue, width: 136, height: 136, imageWidth: 1000, imageHeight: 1000 })!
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

describe('cluePatchTransform', () => {
  it('should map canvas corners to the photographed clue corners', () => {
    const clue: ClueSource = {
      corners: [[0.1, 0.2], [0.5, 0.2], [0.5, 0.3], [0.1, 0.3]],
      aspect: 4,
    }
    const transform = cluePatchTransform({ clue, width: 200, height: 50, imageWidth: 1000, imageHeight: 1000 })!

    expect(patchSourcePoint(transform, 0, 0)).toEqual([100, 200])
    expect(patchSourcePoint(transform, 200, 0)).toEqual([500, 200])
    expect(patchSourcePoint(transform, 0, 50)).toEqual([100, 300])
    expect(patchSourcePoint(transform, 200, 50)).toEqual([500, 300])
  })

  it('should keep a rotated clue upright in the canvas', () => {
    const clue: ClueSource = {
      corners: [[0.8, 0.1], [0.8, 0.5], [0.7, 0.5], [0.7, 0.1]],
      aspect: 4,
    }
    const transform = cluePatchTransform({ clue, width: 200, height: 50, imageWidth: 1000, imageHeight: 1000 })!
    const matrix = patchCanvasMatrix(transform)!

    expect(toCanvas(matrix, 800, 100)[0]).toBeCloseTo(0, 6)
    expect(toCanvas(matrix, 800, 100)[1]).toBeCloseTo(0, 6)
    expect(toCanvas(matrix, 800, 500)[0]).toBeCloseTo(200, 6)
    expect(toCanvas(matrix, 700, 100)[1]).toBeCloseTo(50, 6)
  })

  it('should keep all four corners inside the lens when the clue is perspective-distorted', () => {
    const clue: ClueSource = {
      corners: [[0.1, 0.2], [0.5, 0.2], [0.6, 0.3], [0.1, 0.3]],
      aspect: 4,
    }
    const width = 200
    const height = 50
    const transform = cluePatchTransform({ clue, width, height, imageWidth: 1000, imageHeight: 1000 })!
    const matrix = patchCanvasMatrix(transform)!

    for (const [x, y] of clue.corners) {
      const [canvasX, canvasY] = toCanvas(matrix, x * 1000, y * 1000)
      expect(canvasX).toBeGreaterThanOrEqual(-1e-6)
      expect(canvasX).toBeLessThanOrEqual(width + 1e-6)
      expect(canvasY).toBeGreaterThanOrEqual(-1e-6)
      expect(canvasY).toBeLessThanOrEqual(height + 1e-6)
    }
  })

  it('should reject invalid dimensions or missing corners', () => {
    const clue: ClueSource = { corners: [[0, 0], [1, 0], [1, 1], [0, 1]], aspect: 1 }
    expect(cluePatchTransform({ clue, width: 0, height: 50, imageWidth: 1000, imageHeight: 1000 })).toBeNull()
    expect(cluePatchTransform({ clue: { corners: [[0, 0]], aspect: 1 }, width: 100, height: 50, imageWidth: 1000, imageHeight: 1000 })).toBeNull()
  })
})

describe('buildClueSources', () => {
  const identity: [number, number, number, number, number, number, number, number, number] = [1, 0, 0, 0, 1, 0, 0, 0, 1]

  it('should project clue bounding boxes into normalised photo coordinates and interpolate a missing slot in the same column', () => {
    const sources = buildClueSources({
      clues: [
        { number: 1, direction: 'across', bbox: { x0: 100, y0: 100, x1: 400, y1: 140 } },
        { number: 3, direction: 'across', bbox: { x0: 100, y0: 200, x1: 400, y1: 240 } },
      ],
      slots: [
        { number: 1, direction: 'across', length: 5 },
        { number: 2, direction: 'across', length: 5 },
        { number: 3, direction: 'across', length: 5 },
      ],
      sourceFromTarget: identity,
      imageWidth: 1000,
      imageHeight: 1000,
    })!

    expect(sources['1-across']!.aspect).toBeCloseTo(316 / 48, 6)
    expect(sources['2-across']).toBeDefined()
    expect(sources['2-across']!.corners[0]![1]).toBeGreaterThan(0.1)
    expect(sources['2-across']!.corners[2]![1]).toBeLessThan(0.24)

    const projected = buildClueSources({
      clues: [{ number: 1, direction: 'across', bbox: { x0: 100, y0: 100, x1: 400, y1: 140 } }],
      slots: [{ number: 1, direction: 'across', length: 5 }],
      sourceFromTarget: [2, 0, 10, 0, 3, 20, 0, 0, 1],
      imageWidth: 2000,
      imageHeight: 1000,
    })!
    const expected = [[0.097, 0.308], [0.413, 0.308], [0.413, 0.452], [0.097, 0.452]]
    expect(projected['1-across']!.corners).toHaveLength(4)
    projected['1-across']!.corners.forEach(([x, y], index) => {
      expect(x).toBeCloseTo(expected[index]![0]!, 6)
      expect(y).toBeCloseTo(expected[index]![1]!, 6)
    })
  })

  it('should not interpolate across different columns', () => {
    const sources = buildClueSources({
      clues: [
        { number: 1, direction: 'across', bbox: { x0: 50, y0: 100, x1: 300, y1: 140 } },
        { number: 3, direction: 'across', bbox: { x0: 500, y0: 200, x1: 750, y1: 240 } },
      ],
      slots: [
        { number: 1, direction: 'across', length: 5 },
        { number: 2, direction: 'across', length: 5 },
        { number: 3, direction: 'across', length: 5 },
      ],
      sourceFromTarget: identity,
      imageWidth: 1000,
      imageHeight: 1000,
    })!

    expect(sources['2-across']).toBeUndefined()
  })
})

describe('adjustScanSource', () => {
  it('should extend and trim corners along resized edges while keeping clue sources', () => {
    const original: ScanSource = {
      corners: [[0.2, 0.2], [0.6, 0.2], [0.6, 0.6], [0.2, 0.6]],
      rows: 4,
      cols: 4,
      clues: { '1-across': { corners: [[0, 0], [0.1, 0], [0.1, 0.05], [0, 0.05]], aspect: 2 } },
    }
    const adjusted = adjustScanSource(original, { top: 1, bottom: 0, left: 0, right: -1 })

    expect(adjusted.rows).toBe(5)
    expect(adjusted.cols).toBe(3)
    expect(adjusted.corners[0]![0]).toBeCloseTo(0.2, 6)
    expect(adjusted.corners[0]![1]).toBeCloseTo(0.1, 6)
    expect(adjusted.corners[1]![0]).toBeCloseTo(0.5, 6)
    expect(adjusted.corners[2]![1]).toBeCloseTo(0.6, 6)
    expect(adjusted.clues).toBe(original.clues)
  })

  it('should return the same reference when no edge changed', () => {
    expect(adjustScanSource(square, { top: 0, bottom: 0, left: 0, right: 0 })).toBe(square)
  })

  it('should clear board corners while preserving clue sources when projection crosses the horizon', () => {
    const steep: ScanSource = {
      corners: [[0.3, 0.2], [0.7, 0.2], [0.95, 0.9], [0.05, 0.9]],
      rows: 5,
      cols: 5,
      clues: { '1-across': { corners: [[0, 0], [0.1, 0], [0.1, 0.05], [0, 0.05]], aspect: 2 } },
    }
    const adjusted = adjustScanSource(steep, { top: 0, bottom: 20, left: 0, right: 0 })

    expect(adjusted.rows).toBe(25)
    expect(adjusted.cols).toBe(5)
    expect(adjusted.corners).toEqual([])
    expect(adjusted.clues).toBe(steep.clues)
  })
})

describe('boardLensTriangles', () => {
  it('should map every tile vertex of a perspective-sheared board accurately onto the canvas', () => {
    const normalisedSheared: ScanSource = {
      corners: sheared.corners.map(([x, y]) => [x / 1000, y / 1000]),
      rows: 15,
      cols: 15,
    }
    const divisions = 4
    const width = 400
    const height = 400
    const triangles = boardLensTriangles({
      source: normalisedSheared,
      width,
      height,
      imageWidth: 1000,
      imageHeight: 1000,
      divisions,
    })

    expect(triangles).toHaveLength(divisions * divisions * 2)

    const unitToPage = perspectiveTransform([[0, 0], [1, 0], [1, 1], [0, 1]], normalisedSheared.corners)!
    const sourceAt = (u: number, v: number): [number, number] => {
      const [x, y] = applyHomography(unitToPage, [u, v])
      return [x * 1000, y * 1000]
    }
    const canvasAt = (u: number, v: number): [number, number] => [u * width, v * height]

    for (let row = 0; row < divisions; row++) {
      const v0 = row / divisions
      const v1 = (row + 1) / divisions
      for (let col = 0; col < divisions; col++) {
        const u0 = col / divisions
        const u1 = (col + 1) / divisions
        const base = (row * divisions + col) * 2

        const first = triangles[base]!
        const firstPairs: [[number, number], [number, number]][] = [
          [sourceAt(u0, v0), canvasAt(u0, v0)],
          [sourceAt(u1, v0), canvasAt(u1, v0)],
          [sourceAt(u0, v1), canvasAt(u0, v1)],
        ]
        for (const [sourcePoint, expectedCanvas] of firstPairs) {
          const [actualX, actualY] = toCanvas(first.matrix, sourcePoint[0], sourcePoint[1])
          expect(actualX).toBeCloseTo(expectedCanvas[0], 5)
          expect(actualY).toBeCloseTo(expectedCanvas[1], 5)
        }

        const second = triangles[base + 1]!
        const secondPairs: [[number, number], [number, number]][] = [
          [sourceAt(u1, v1), canvasAt(u1, v1)],
          [sourceAt(u0, v1), canvasAt(u0, v1)],
          [sourceAt(u1, v0), canvasAt(u1, v0)],
        ]
        for (const [sourcePoint, expectedCanvas] of secondPairs) {
          const [actualX, actualY] = toCanvas(second.matrix, sourcePoint[0], sourcePoint[1])
          expect(actualX).toBeCloseTo(expectedCanvas[0], 5)
          expect(actualY).toBeCloseTo(expectedCanvas[1], 5)
        }
      }
    }
  })

  it('should return no triangles for degenerate quads or invalid dimensions', () => {
    expect(boardLensTriangles({ source: square, width: 0, height: 400, imageWidth: 1000, imageHeight: 1000 })).toEqual([])
    expect(boardLensTriangles({
      source: { ...square, corners: [[0, 0], [0, 0], [0, 0], [0, 0]] },
      width: 400,
      height: 400,
      imageWidth: 1000,
      imageHeight: 1000,
    })).toEqual([])
  })
})
