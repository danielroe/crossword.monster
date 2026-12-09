import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Grid } from '#shared/types/grid'
import PuzzleThumbnail from '~/components/PuzzleThumbnail.vue'

const grid: Grid = [
  [
    { row: 0, col: 0, isBlack: false, number: 1, value: 'C' },
    { row: 0, col: 1, isBlack: false, value: 'A' },
  ],
  [
    { row: 1, col: 0, isBlack: true },
    { row: 1, col: 1, isBlack: false },
  ],
]

describe('PuzzleThumbnail', () => {
  it('draws the black squares and the rules as one path each', async () => {
    const wrapper = await mountSuspended(PuzzleThumbnail, { props: { grid } })
    const paths = wrapper.findAll('path')

    expect(paths.map(path => path.attributes('d'))).toEqual(['M1 0v2M0 1h2', 'M0 1h1v1h-1z'])
    expect(wrapper.get('svg').attributes('viewBox')).toBe('0 0 2 2')
  })

  it('shows the letters filled in so far', async () => {
    const wrapper = await mountSuspended(PuzzleThumbnail, { props: { grid } })

    expect(wrapper.findAll('text').map(letter => letter.text())).toEqual(['C', 'A'])
  })
})
