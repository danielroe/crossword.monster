import { describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Clue, Grid, ScanSource } from '#shared/types/grid'
import ClueEditor from '~/components/ClueEditor.vue'

function createGrid(pattern: string[]): Grid {
  return assignCellNumbers(pattern.map((line, row) => [...line].map((char, col) => ({ row, col, isBlack: char === '#' }))))
}

describe('ClueEditor', () => {
  it('should edit misread text, fill missing clues, and clear uncertain when fixed', async () => {
    const grid = createGrid(['...', '.#.', '...'])
    const clues: Clue[] = [
      { number: 1, direction: 'across', text: 'Garbled pet (5)', uncertain: true },
      { number: 1, direction: 'down', text: 'Road vehicle (3)' },
      { number: 2, direction: 'down', text: 'Unit of weight (3)' },
    ]
    const wrapper = await mountSuspended(ClueEditor, { props: { grid, clues } })

    expect(wrapper.text()).toContain('3 of 4 matched')
    expect(wrapper.text()).toContain('1 missing')
    expect(wrapper.text()).toContain('1 may be misread')

    await wrapper.get('#clue-edit-1-across').setValue('Feline pet (3)')
    await wrapper.get('#clue-edit-3-across').setValue('Move quickly (3)')

    expect(wrapper.text()).toContain('4 of 4 matched')

    await wrapper.findAll('button').find(b => b.text() === 'Done')!.trigger('click')
    const [saved, unclaimed] = wrapper.emitted('save')![0]!
    expect(saved).toEqual([
      { number: 1, direction: 'across', text: 'Feline pet (3)' },
      { number: 3, direction: 'across', text: 'Move quickly (3)' },
      { number: 1, direction: 'down', text: 'Road vehicle (3)' },
      { number: 2, direction: 'down', text: 'Unit of weight (3)' },
    ])
    expect(unclaimed).toEqual([])
  })

  it('should re-allocate unclaimed clues to slots and move displaced clues to unclaimed', async () => {
    const grid = createGrid(['...', '.#.', '...'])
    const clues: Clue[] = [
      { number: 1, direction: 'across', text: 'Existing across (3)' },
    ]
    const unclaimed: Clue[] = [
      { number: 9, direction: 'across', text: 'Recovered bottom (3)' },
      { number: 10, direction: 'down', text: 'Noise' },
    ]
    const source: ScanSource = {
      corners: [[0, 0], [1, 0], [1, 1], [0, 1]],
      rows: 3,
      cols: 3,
      clues: {
        '9-across': { corners: [[0.1, 0.7], [0.5, 0.7], [0.5, 0.75], [0.1, 0.75]], aspect: 8 },
      },
    }
    const wrapper = await mountSuspended(ClueEditor, { props: { grid, clues, unclaimed, source } })

    await wrapper.get('select[aria-label="Assign 9 Across to slot"]').setValue('1-across')
    await wrapper.get('button[aria-label="Discard 10 Down"]').trigger('click')

    expect(wrapper.text()).toContain('Existing across (3)')
    await wrapper.get('select[aria-label="Assign 1 Across to slot"]').setValue('3-across')

    await wrapper.findAll('button').find(b => b.text() === 'Done')!.trigger('click')
    const [saved, nextUnclaimed, nextSources] = wrapper.emitted('save')![0]!
    expect(saved).toEqual([
      { number: 1, direction: 'across', text: 'Recovered bottom (3)' },
      { number: 3, direction: 'across', text: 'Existing across (3)' },
    ])
    expect(nextUnclaimed).toEqual([])
    expect(nextSources?.['1-across']).toEqual(source.clues!['9-across'])
  })

  it('should swap clues between slots and move a clue to unclaimed', async () => {
    const grid = createGrid(['...', '.#.', '...'])
    const clues: Clue[] = [
      { number: 1, direction: 'across', text: 'Bottom clue (3)' },
      { number: 3, direction: 'across', text: 'Top clue (3)' },
      { number: 1, direction: 'down', text: 'Stray (3)' },
    ]
    const wrapper = await mountSuspended(ClueEditor, { props: { grid, clues } })

    await wrapper.get('button[aria-label="Move 1 Across to another slot"]').trigger('click')
    await wrapper.get('select[aria-label="Target slot for 1 Across"]').setValue('3-across')

    await wrapper.get('button[aria-label="Move 1 Down to another slot"]').trigger('click')
    await wrapper.get('select[aria-label="Target slot for 1 Down"]').setValue('__unclaimed__')

    await wrapper.findAll('button').find(b => b.text() === 'Done')!.trigger('click')
    const [saved, nextUnclaimed] = wrapper.emitted('save')![0]!
    expect(saved).toEqual([
      { number: 1, direction: 'across', text: 'Top clue (3)' },
      { number: 3, direction: 'across', text: 'Bottom clue (3)' },
    ])
    expect(nextUnclaimed).toEqual([{ number: 1, direction: 'down', text: 'Stray (3)' }])
  })

  it('should filter to clues needing attention and auto-open photos for them', async () => {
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
      const grid = createGrid(['...', '.#.', '...'])
      const clues: Clue[] = [
        { number: 1, direction: 'across', text: 'Good clue (3)' },
        { number: 3, direction: 'across', text: 'Wrong length (5)', uncertain: true },
        { number: 1, direction: 'down', text: 'Good down (3)' },
        { number: 2, direction: 'down', text: 'Good right (3)' },
      ]
      const source: ScanSource = {
        corners: [[0, 0], [1, 0], [1, 1], [0, 1]],
        rows: 3,
        cols: 3,
        clues: {
          '1-across': { corners: [[0.1, 0.7], [0.5, 0.7], [0.5, 0.75], [0.1, 0.75]], aspect: 8 },
          '3-across': { corners: [[0.1, 0.8], [0.5, 0.8], [0.5, 0.85], [0.1, 0.85]], aspect: 8 },
        },
      }
      const wrapper = await mountSuspended(ClueEditor, { props: { grid, clues, source, photoUrl: 'blob:photo' } })

      expect(wrapper.find('canvas[aria-label="Photographed clue 3 Across"]').exists()).toBe(true)
      expect(wrapper.find('canvas[aria-label="Photographed clue 1 Across"]').exists()).toBe(false)

      await wrapper.findAll('button').find(b => b.text().startsWith('Needs attention'))!.trigger('click')
      expect(wrapper.findAll('textarea')).toHaveLength(1)
      expect(wrapper.find('#clue-edit-3-across').exists()).toBe(true)

      await wrapper.findAll('button').find(b => b.text() === 'Cancel')!.trigger('click')
      expect(wrapper.emitted('cancel')).toHaveLength(1)
      expect(wrapper.emitted('save')).toBeUndefined()
    }
    finally {
      vi.stubGlobal('Image', originalImage)
    }
  })

  it('should keep a missing clue input mounted while typing in Needs attention mode', async () => {
    const grid = createGrid(['...', '.#.', '...'])
    const wrapper = await mountSuspended(ClueEditor, { props: { grid, clues: [] } })

    await wrapper.findAll('button').find(b => b.text().startsWith('Needs attention'))!.trigger('click')
    await wrapper.get('#clue-edit-1-across').setValue('F')
    expect(wrapper.find('#clue-edit-1-across').exists()).toBe(true)
    await wrapper.get('#clue-edit-1-across').setValue('Feline pet (3)')
  })

  it('should keep the incoming photo region when an unclaimed clue replaces a photographed slot', async () => {
    const grid = createGrid(['...', '.#.', '...'])
    const oldPhoto = { corners: [[0, 0], [0.4, 0], [0.4, 0.1], [0, 0.1]] as [number, number][], aspect: 4 }
    const incomingPhoto = { corners: [[0, 0.5], [0.4, 0.5], [0.4, 0.6], [0, 0.6]] as [number, number][], aspect: 4 }
    const source: ScanSource = {
      corners: [[0, 0], [1, 0], [1, 1], [0, 1]],
      rows: 3,
      cols: 3,
      clues: { '1-across': oldPhoto, '9-across': incomingPhoto },
    }
    const wrapper = await mountSuspended(ClueEditor, {
      props: {
        grid,
        source,
        clues: [{ number: 1, direction: 'across', text: 'Old clue (3)' }],
        unclaimed: [{ number: 9, direction: 'across', text: 'Incoming clue (3)' }],
      },
    })

    await wrapper.get('select[aria-label="Assign 9 Across to slot"]').setValue('1-across')
    await wrapper.findAll('button').find(b => b.text() === 'Done')!.trigger('click')
    const [saved, displaced, nextSources] = wrapper.emitted('save')![0]!
    expect(saved).toEqual([{ number: 1, direction: 'across', text: 'Incoming clue (3)' }])
    expect(displaced).toEqual([{ number: 1, direction: 'across', text: 'Old clue (3)' }])
    expect(nextSources?.['1-across']).toEqual(incomingPhoto)
  })
})
