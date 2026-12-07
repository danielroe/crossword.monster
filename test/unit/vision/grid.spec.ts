import { describe, expect, it } from 'vitest'
import type { DetectedGrid } from '../../../app/vision/grid'
import { detectGrid } from '../../../app/vision/grid'
import type { GrayImage } from '../../../app/vision/image'
import { expectedGrid, gridFixtures, loadGray } from './fixtures'

const pattern = (grid: DetectedGrid | null) => grid
  ? grid.cells.map(row => row.map(c => (c.isBlack ? '#' : '.')).join('')).join('\n')
  : 'none'

function render(rows: string[], cell = 40, line = 2, margin = 60): GrayImage {
  const width = rows[0]!.length * cell + 2 * margin
  const height = rows.length * cell + 2 * margin
  const data = new Uint8Array(width * height).fill(255)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const gx = x - margin
      const gy = y - margin
      if (gx < 0 || gy < 0 || gx > rows[0]!.length * cell || gy > rows.length * cell) continue
      const onLine = gx % cell < line || gy % cell < line || gx >= rows[0]!.length * cell - line || gy >= rows.length * cell - line
      if (onLine || rows[Math.floor(gy / cell)]?.[Math.floor(gx / cell)] === '#') data[y * width + x] = 20
    }
  }
  return { width, height, data }
}

describe('detectGrid', () => {
  it.each(gridFixtures)('should read the grid in %s', async (name) => {
    expect(pattern(detectGrid(await loadGray(name)))).toBe(expectedGrid(name))
  })

  it('should keep rows and columns when the first cells only connect vertically', () => {
    const rows = ['.#.#.', '.#.#.', '.....', '.#.#.', '.....', '.#.#.', '.#.#.']
    expect(pattern(detectGrid(render(rows)))).toBe(rows.join('\n'))
  })
})
