import { describe, expect, it } from 'vitest'
import { applyHomography } from '../../../app/vision/geometry'
import type { DetectedGrid } from '../../../app/vision/grid'
import { prepareClueSheet } from '../../../app/vision/page'

describe('prepareClueSheet', () => {
  it('should map the rectified grid back to the original perspective quad', () => {
    const gray = { width: 400, height: 300, data: new Uint8Array(400 * 300).fill(255) }
    const grid: DetectedGrid = {
      corners: [[70, 40], [310, 65], [280, 250], [90, 220]],
      rows: 4,
      cols: 4,
      cells: [],
      score: 1,
      separation: 1,
      symmetry: 1,
      repaired: 0,
    }

    const sheet = prepareClueSheet(gray, grid)
    const { left, top, width, height } = sheet.grid!
    const placed: [number, number][] = [
      [left, top],
      [left + width, top],
      [left + width, top + height],
      [left, top + height],
    ]

    placed.forEach((point, index) => {
      const actual = applyHomography(sheet.sourceFromTarget, point)
      expect(actual[0]).toBeCloseTo(grid.corners[index]![0], 6)
      expect(actual[1]).toBeCloseTo(grid.corners[index]![1], 6)
    })
  })
})
