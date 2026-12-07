import { beforeEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Clue } from '#shared/types/grid'
import CrosswordGrid from '~/components/CrosswordGrid.vue'

const defaultPattern = [
  '...',
  '.#.',
  '...',
]

function createGrid(pattern: string[]) {
  return reactive(assignCellNumbers(pattern.map((line, row) => [...line].map((char, col) => ({ row, col, isBlack: char === '#' })))))
}

const clues: Clue[] = [
  { number: 1, direction: 'across', text: 'Top row (3)' },
  { number: 1, direction: 'down', text: 'Left column (3)' },
  { number: 2, direction: 'down', text: 'Right column (3)' },
  { number: 3, direction: 'across', text: 'Bottom row (3)' },
]

async function mountGrid(pattern = defaultPattern) {
  const wrapper = await mountSuspended(CrosswordGrid, {
    props: { grid: createGrid(pattern), clues },
    attachTo: document.body,
  })
  const input = wrapper.get('input').element as HTMLInputElement
  input.focus()
  await nextTick()
  return { wrapper, input }
}

function pressKey(target: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true, ...init })
  target.dispatchEvent(event)
  return event
}

function letters(wrapper: Awaited<ReturnType<typeof mountGrid>>['wrapper']) {
  return wrapper.findAll('.cell-letter').map(cell => cell.text())
}

describe('CrosswordGrid', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('shows the clue for the word containing a numbered cell', async () => {
    const { wrapper } = await mountGrid()

    await wrapper.findAll('.board > div')[2]!.trigger('click')

    const clue = wrapper.get('[aria-live]').text()
    expect(clue).toContain('1 Across')
    expect(clue).toContain('Top row (3)')
    wrapper.unmount()
  })

  it('selects the first cell when the grid receives keyboard focus', async () => {
    const { wrapper, input } = await mountGrid()

    expect(input.getAttribute('aria-label')).toBe('1 Across, letter 1 of 3, blank')
    wrapper.unmount()
  })

  it('toggles direction only when the selected cell belongs to a word in both directions', async () => {
    const { wrapper, input } = await mountGrid()
    const cells = wrapper.findAll('.board > div')

    await cells[2]!.trigger('click')
    await cells[2]!.trigger('click')
    expect(wrapper.get('[aria-live]').text()).toContain('2 Down')
    expect(wrapper.get('[aria-live]').text()).toContain('Right column (3)')

    await cells[1]!.trigger('click')
    expect(wrapper.get('[aria-live]').text()).toContain('1 Across')
    pressKey(input, ' ')
    await nextTick()
    expect(wrapper.get('[aria-live]').text()).toContain('1 Across')
    wrapper.unmount()
  })

  it('moves between words with Tab and releases focus after the last word', async () => {
    const { wrapper, input } = await mountGrid()

    expect(pressKey(input, 'Tab').defaultPrevented).toBe(true)
    await nextTick()
    expect(input.getAttribute('aria-label')).toMatch(/^3 Across/)

    expect(pressKey(input, 'Tab').defaultPrevented).toBe(false)
    expect(pressKey(input, 'Tab', { shiftKey: true }).defaultPrevented).toBe(true)
    await nextTick()
    expect(input.getAttribute('aria-label')).toMatch(/^1 Across/)

    expect(pressKey(input, 'Tab', { shiftKey: true }).defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  it('releases Tab in both directions when there is only one word', async () => {
    const { wrapper, input } = await mountGrid(['...'])

    expect(pressKey(input, 'Tab').defaultPrevented).toBe(false)
    expect(pressKey(input, 'Tab', { shiftKey: true }).defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  it('enters letters and advances along the current word', async () => {
    const { wrapper, input } = await mountGrid()

    pressKey(input, 'c')
    pressKey(input, 'a')
    await nextTick()

    expect(input.getAttribute('aria-label')).toBe('1 Across, letter 3 of 3, blank')
    expect(letters(wrapper).slice(0, 3)).toEqual(['C', 'A', ''])
    wrapper.unmount()
  })

  it('erases the previous letter on Backspace from a blank cell and clears in place on Delete', async () => {
    const { wrapper, input } = await mountGrid()

    pressKey(input, 'c')
    pressKey(input, 'a')
    pressKey(input, 'Backspace')
    await nextTick()
    expect(input.getAttribute('aria-label')).toBe('1 Across, letter 2 of 3, blank')
    expect(letters(wrapper).slice(0, 3)).toEqual(['C', '', ''])

    pressKey(input, 'ArrowLeft')
    pressKey(input, 'Delete')
    await nextTick()
    expect(input.getAttribute('aria-label')).toBe('1 Across, letter 1 of 3, blank')
    expect(letters(wrapper).slice(0, 3)).toEqual(['', '', ''])
    wrapper.unmount()
  })

  it('moves to the next word on Enter', async () => {
    const { wrapper, input } = await mountGrid()

    expect(pressKey(input, 'Enter').defaultPrevented).toBe(true)
    await nextTick()
    expect(input.getAttribute('aria-label')).toMatch(/^3 Across/)
    wrapper.unmount()
  })
})
