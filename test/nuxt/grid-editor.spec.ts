import { describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Grid, ScanSource } from '#shared/types/grid'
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
    const [saved] = wrapper.emitted('save')![0]!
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
    const [saved] = wrapper.emitted('save')![0]!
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
    const [saved] = wrapper.emitted('save')![0]!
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

  it('should add and remove rows and columns on any edge while preserving existing cells', async () => {
    const grid = createGrid(['...', '.#.', '...'])
    grid[0]![0] = { ...grid[0]![0]!, value: 'A', uncertain: true }
    const wrapper = await mountSuspended(GridEditor, { props: { grid } })

    await wrapper.get('button[aria-label="Add top row"]').trigger('click')
    await wrapper.get('button[aria-label="Add left column"]').trigger('click')
    expect(wrapper.text()).toContain('4 × 4')
    expect(wrapper.text()).toContain('0 cells changed')

    await wrapper.get('button[aria-label="Remove bottom row"]').trigger('click')
    await wrapper.get('button[aria-label="Remove right column"]').trigger('click')
    expect(wrapper.text()).toContain('3 × 3')

    await wrapper.findAll('button').find(b => b.text() === 'Done')!.trigger('click')
    const [saved, resize] = wrapper.emitted('save')![0]!
    expect(pattern(saved)).toEqual(['...', '...', '..#'])
    expect(saved[1]![1]).toMatchObject({ row: 1, col: 1, value: 'A', uncertain: true })
    expect(saved[2]![2]).toMatchObject({ row: 2, col: 2, isBlack: true })
    expect(resize).toEqual({ top: 1, bottom: -1, left: 1, right: -1 })
  })

  it('should count a replaced filled cell as changed when an edge is removed and added back', async () => {
    const grid = createGrid(['...', '.#.', '...'])
    grid[0]![0] = { ...grid[0]![0]!, value: 'A' }
    const wrapper = await mountSuspended(GridEditor, { props: { grid } })

    await wrapper.get('button[aria-label="Remove top row"]').trigger('click')
    await wrapper.get('button[aria-label="Add top row"]').trigger('click')
    expect(wrapper.text()).toContain('1 cell changed')
  })

  it('should not shrink below 2 rows or 2 columns', async () => {
    const grid = createGrid(['..', '..'])
    const wrapper = await mountSuspended(GridEditor, { props: { grid } })

    expect(wrapper.get('button[aria-label="Remove top row"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[aria-label="Remove bottom row"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[aria-label="Remove left column"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[aria-label="Remove right column"]').attributes('disabled')).toBeDefined()

    await wrapper.get('button[aria-label="Add bottom row"]').trigger('click')
    expect(wrapper.get('button[aria-label="Remove top row"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.findAll('.board > button')).toHaveLength(6)
  })

  it('should offer a whole-board lens switch only when the scan photo is present', async () => {
    const grid = createGrid(['...', '.#.', '...'])
    const source: ScanSource = { corners: [[0, 0], [1, 0], [1, 1], [0, 1]], rows: 3, cols: 3 }

    const withoutPhoto = await mountSuspended(GridEditor, { props: { grid, source } })
    expect(withoutPhoto.find('[role="switch"]').exists()).toBe(false)

    const originalImage = window.Image
    class InstantImage {
      naturalWidth = 1000
      naturalHeight = 1000
      private listeners: (() => void)[] = []
      addEventListener(type: string, listener: () => void) {
        if (type === 'load') this.listeners.push(listener)
      }

      set src(_value: string) {
        for (const listener of this.listeners) listener()
      }
    }
    vi.stubGlobal('Image', InstantImage)
    try {
      const wrapper = await mountSuspended(GridEditor, { props: { grid, source, photoUrl: 'blob:photo' } })
      const lens = wrapper.get('[role="switch"]')
      expect(lens.text()).toBe('Lens')
      expect(lens.attributes('aria-checked')).toBe('true')
      expect(wrapper.find('canvas').exists()).toBe(true)
      expect(wrapper.findAll('.cell-number')).toHaveLength(0)
      expect(wrapper.findAll('.board > button')[4]!.classes()).toContain('lens-black')

      await lens.trigger('click')
      expect(lens.attributes('aria-checked')).toBe('false')
      expect(wrapper.find('canvas').exists()).toBe(false)
      expect(wrapper.findAll('.cell-number').length).toBeGreaterThan(0)

      await lens.trigger('click')
      expect(lens.attributes('aria-checked')).toBe('true')
      expect(wrapper.find('canvas').exists()).toBe(true)

      await wrapper.setProps({ photoUrl: null })
      expect(wrapper.find('canvas').exists()).toBe(false)
    }
    finally {
      vi.stubGlobal('Image', originalImage)
    }
  })

  it('should ignore late load events from superseded photo URLs', async () => {
    const grid = createGrid(['...', '.#.', '...'])
    const source: ScanSource = { corners: [[0, 0], [1, 0], [1, 1], [0, 1]], rows: 3, cols: 3 }
    const originalImage = window.Image
    const pending: Record<string, () => void> = {}
    class DeferredImage {
      naturalWidth = 1000
      naturalHeight = 1000
      private onLoad?: () => void
      addEventListener(type: string, listener: () => void) {
        if (type === 'load') this.onLoad = listener
      }

      set src(value: string) {
        pending[value] = () => this.onLoad?.()
      }
    }
    vi.stubGlobal('Image', DeferredImage)
    try {
      const wrapper = await mountSuspended(GridEditor, { props: { grid, source, photoUrl: 'blob:first' } })
      await wrapper.setProps({ photoUrl: null })
      pending['blob:first']?.()
      await nextTick()
      expect(wrapper.find('canvas').exists()).toBe(false)
    }
    finally {
      vi.stubGlobal('Image', originalImage)
    }
  })
})
