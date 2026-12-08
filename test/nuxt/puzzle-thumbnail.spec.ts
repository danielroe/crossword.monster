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
  it('draws every square, with the black ones marked', async () => {
    const wrapper = await mountSuspended(PuzzleThumbnail, { props: { grid } })
    const cells = wrapper.findAll('.cell')

    expect(cells).toHaveLength(4)
    expect(cells.map(cell => cell.classes('bg-ink-900'))).toEqual([false, false, true, false])
  })

  it('shows the letters filled in so far', async () => {
    const wrapper = await mountSuspended(PuzzleThumbnail, { props: { grid } })

    expect(wrapper.text()).toBe('CA')
  })
})
