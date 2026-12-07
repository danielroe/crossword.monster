import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Grid } from '#shared/types/grid'
import GridEditor from '~/components/GridEditor.vue'

function createGrid(pattern: string[]): Grid {
  return assignCellNumbers(pattern.map((line, row) => [...line].map((char, col) => ({ row, col, isBlack: char === '#' }))))
}

const pattern = (grid: Grid) => grid.map(row => row.map(cell => cell.isBlack ? '#' : '.').join(''))

describe('GridEditor', () => {
  it('should toggle cells and renumber the grid', async () => {
    const grid = createGrid(['...', '...', '...'])
    const wrapper = await mountSuspended(GridEditor, { props: { grid } })
    const cells = wrapper.findAll('.board > button')

    await cells[4]!.trigger('click')
    expect(cells[4]!.attributes('aria-label')).toBe('Row 2, column 2, black')
    expect(wrapper.findAll('.cell-number').map(n => n.text())).toEqual(['1', '2', '3'])
    expect(wrapper.text()).toContain('1 cell changed')

    await wrapper.findAll('button').find(b => b.text() === 'Done')!.trigger('click')
    const [saved] = wrapper.emitted('save')![0] as [Grid]
    expect(pattern(saved)).toEqual(['...', '.#.', '...'])
    expect(saved[2]![0]!.number).toBe(3)
    expect(pattern(grid)).toEqual(['...', '...', '...'])
  })

  it('should clear the letter and the misread flag of a toggled cell', async () => {
    const grid = createGrid(['..', '..'])
    grid[0]![1] = { ...grid[0]![1]!, value: 'A', uncertain: true }
    const wrapper = await mountSuspended(GridEditor, { props: { grid } })

    await wrapper.findAll('.board > button')[1]!.trigger('click')
    await wrapper.findAll('button').find(b => b.text() === 'Done')!.trigger('click')
    const [saved] = wrapper.emitted('save')![0] as [Grid]
    expect(saved[0]![1]).toMatchObject({ isBlack: true, uncertain: false })
    expect(saved[0]![1]!.value).toBeUndefined()
  })

  it('should restore the letter and flag when a cell is switched back', async () => {
    const grid = createGrid(['..', '..'])
    grid[0]![1] = { ...grid[0]![1]!, value: 'A', uncertain: true }
    const wrapper = await mountSuspended(GridEditor, { props: { grid } })

    await wrapper.findAll('.board > button')[1]!.trigger('click')
    await wrapper.findAll('.board > button')[1]!.trigger('click')
    await wrapper.findAll('button').find(b => b.text() === 'Done')!.trigger('click')
    const [saved] = wrapper.emitted('save')![0] as [Grid]
    expect(saved[0]![1]).toMatchObject({ isBlack: false, value: 'A', uncertain: true })
  })

  it('should leave the grid as it was on cancel', async () => {
    const grid = createGrid(['..', '..'])
    const wrapper = await mountSuspended(GridEditor, { props: { grid } })

    await wrapper.findAll('.board > button')[0]!.trigger('click')
    await wrapper.findAll('button').find(b => b.text() === 'Cancel')!.trigger('click')
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('save')).toBeUndefined()
    expect(pattern(grid)).toEqual(['..', '..'])
  })
})
