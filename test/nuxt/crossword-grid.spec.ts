import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { toast } from 'vue-sonner'
import type { Clue, ScanSource } from '#shared/types/grid'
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

async function mountGrid(pattern = defaultPattern, extra: Partial<{ clues: Clue[], source: ScanSource, photoUrl: string }> = {}) {
  const wrapper = await mountSuspended(CrosswordGrid, {
    props: { grid: createGrid(pattern), clues, ...extra },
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

  it('restores saved progress for the same puzzle but not a different puzzle with the same grid', async () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '')
    try {
      const otherClues: Clue[] = [
        { number: 1, direction: 'across', text: 'Feline pet (3)' },
        { number: 1, direction: 'down', text: 'Vehicle (3)' },
        { number: 2, direction: 'down', text: 'Drink (3)' },
        { number: 3, direction: 'across', text: 'Floor covering (3)' },
      ]

      const first = await mountGrid()
      pressKey(first.input, 'c')
      pressKey(first.input, 'a')
      pressKey(first.input, 't')
      await nextTick()
      first.wrapper.unmount()

      const different = await mountGrid(defaultPattern, { clues: otherClues })
      expect(letters(different.wrapper).slice(0, 3)).toEqual(['', '', ''])
      expect(toastSpy).not.toHaveBeenCalled()
      different.wrapper.unmount()

      const same = await mountGrid()
      expect(letters(same.wrapper).slice(0, 3)).toEqual(['C', 'A', 'T'])
      expect(toastSpy).toHaveBeenCalledWith('Restored your answers from last time')
      same.wrapper.unmount()
    }
    finally {
      toastSpy.mockRestore()
    }
  })

  it('does not restore from legacy pattern-only localStorage keys', async () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '')
    try {
      const { rows, cols, pattern } = compressGrid(createGrid(defaultPattern))
      localStorage.setItem(`grid_${rows}_${cols}_${pattern}`, JSON.stringify({ '0-0': 'X', '0-1': 'Y', '0-2': 'Z' }))

      const { wrapper } = await mountGrid()
      expect(letters(wrapper).slice(0, 3)).toEqual(['', '', ''])
      expect(toastSpy).not.toHaveBeenCalled()
      wrapper.unmount()
    }
    finally {
      toastSpy.mockRestore()
    }
  })

  it('glides the cell cursor within a word and snaps it between words', async () => {
    const { wrapper } = await mountGrid()
    const cells = wrapper.findAll('.board .cell')

    await cells[2]!.trigger('click')
    expect(wrapper.get('.cursor').attributes('style')).toContain('transition-duration: 120ms')

    await cells[1]!.trigger('click')
    expect(wrapper.get('.cursor').attributes('style')).toContain('transition-duration: 100ms')

    await cells[6]!.trigger('click')
    expect(wrapper.get('.cursor').attributes('style')).toContain('transition-duration: 0ms')
    wrapper.unmount()
  })

  it('steps through clues with the previous and next clue buttons', async () => {
    const { wrapper, input } = await mountGrid()

    await wrapper.get('button[aria-label="Next clue"]').trigger('click')
    expect(input.getAttribute('aria-label')).toMatch(/^3 Across/)

    await wrapper.get('button[aria-label="Next clue"]').trigger('click')
    expect(input.getAttribute('aria-label')).toMatch(/^1 Across/)

    await wrapper.get('button[aria-label="Previous clue"]').trigger('click')
    expect(input.getAttribute('aria-label')).toMatch(/^3 Across/)
    wrapper.unmount()
  })

  it('points to the printed clues when a scan read none', async () => {
    const source: ScanSource = { corners: [[0, 0], [1, 0], [1, 1], [0, 1]], rows: 3, cols: 3 }
    const { wrapper } = await mountGrid(defaultPattern, { clues: [], source })
    expect(wrapper.get('[aria-live]').text()).toContain('use the printed ones')
    expect(wrapper.text()).not.toContain('Next across')
    wrapper.unmount()
  })

  it('says a shared puzzle came without clues', async () => {
    const { wrapper } = await mountGrid(defaultPattern, { clues: [] })
    expect(wrapper.get('[aria-live]').text()).toContain('shared without its clues')
    wrapper.unmount()
  })

  it('coalesces rapid keystrokes into a single saved write and flushes on hide or clear', async () => {
    const { wrapper, input } = await mountGrid()
    const key = generateGridHash(wrapper.props('grid'), wrapper.props('clues'))
    vi.useFakeTimers()
    const setItemSpy = vi.spyOn(localStorage, 'setItem')
    try {
      setItemSpy.mockClear()

      pressKey(input, 'c')
      pressKey(input, 'a')
      pressKey(input, 't')
      await nextTick()

      expect(setItemSpy).not.toHaveBeenCalled()

      vi.advanceTimersByTime(300)
      expect(setItemSpy).toHaveBeenCalledTimes(1)
      expect(JSON.parse(localStorage.getItem(key)!)).toEqual({
        '0-0': 'C',
        '0-1': 'A',
        '0-2': 'T',
      })

      setItemSpy.mockClear()
      pressKey(input, 'd')
      window.dispatchEvent(new Event('pagehide'))
      expect(setItemSpy).toHaveBeenCalledTimes(1)
      expect(JSON.parse(localStorage.getItem(key)!)).toEqual({
        '0-0': 'C',
        '0-1': 'A',
        '0-2': 'T',
        '2-0': 'D',
      })

      setItemSpy.mockClear()
      pressKey(input, 'o')
      const dialog = wrapper.get('dialog').element as HTMLDialogElement
      dialog.returnValue = 'clear'
      dialog.dispatchEvent(new Event('close'))
      await nextTick()
      vi.advanceTimersByTime(300)
      expect(setItemSpy).not.toHaveBeenCalled()
      expect(localStorage.getItem(key)).toBeNull()
      expect(letters(wrapper)).toEqual(Array(9).fill(''))
    }
    finally {
      wrapper.unmount()
      setItemSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  it('flushes pending answers only when document visibility becomes hidden', async () => {
    const { wrapper, input } = await mountGrid()
    const key = generateGridHash(wrapper.props('grid'), wrapper.props('clues'))
    const visibility = vi.spyOn(document, 'visibilityState', 'get')
    vi.useFakeTimers()
    try {
      pressKey(input, 'c')
      await nextTick()
      expect(localStorage.getItem(key)).toBeNull()

      visibility.mockReturnValue('visible')
      document.dispatchEvent(new Event('visibilitychange'))
      expect(localStorage.getItem(key)).toBeNull()

      visibility.mockReturnValue('hidden')
      document.dispatchEvent(new Event('visibilitychange'))
      expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ '0-0': 'C' })
    }
    finally {
      wrapper.unmount()
      visibility.mockRestore()
      vi.useRealTimers()
    }
  })

  it.each(['Delete', 'Backspace on filled', 'Backspace on blank'])(
    'persists an erasure using %s after the answer was saved',
    async (mode) => {
      const { wrapper, input } = await mountGrid()
      const key = generateGridHash(wrapper.props('grid'), wrapper.props('clues'))
      vi.useFakeTimers()
      try {
        pressKey(input, 'c')
        await nextTick()
        vi.advanceTimersByTime(300)
        expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ '0-0': 'C' })

        if (mode !== 'Backspace on blank') pressKey(input, 'ArrowLeft')
        pressKey(input, mode === 'Delete' ? 'Delete' : 'Backspace')
        await nextTick()
        expect(letters(wrapper)[0]).toBe('')
        vi.advanceTimersByTime(300)
        expect(JSON.parse(localStorage.getItem(key)!)).toEqual({})
      }
      finally {
        wrapper.unmount()
        vi.useRealTimers()
      }
    },
  )

  it('offers the lens as a switch only when the scan photo is present', async () => {
    const source: ScanSource = { corners: [[0, 0], [1, 0], [1, 1], [0, 1]], rows: 3, cols: 3 }
    const shared = await mountGrid(defaultPattern, { source })
    expect(shared.wrapper.find('[role="switch"]').exists()).toBe(false)
    expect(shared.wrapper.find('button[aria-label="Compare clue with photo"]').exists()).toBe(false)
    shared.wrapper.unmount()

    const scanned = await mountGrid(defaultPattern, { source, photoUrl: 'blob:photo' })
    const lens = scanned.wrapper.get('[role="switch"]')
    expect(lens.text()).toBe('Lens')
    expect(lens.attributes('aria-checked')).toBe('false')
    expect(scanned.wrapper.find('button[aria-label="Compare clue with photo"]').exists()).toBe(false)
    scanned.wrapper.unmount()
  })

  it('toggles the clue lens when clue photo regions are present', async () => {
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
      const source: ScanSource = {
        corners: [[0, 0], [1, 0], [1, 1], [0, 1]],
        rows: 3,
        cols: 3,
        clues: {
          '1-across': { corners: [[0.1, 0.7], [0.5, 0.7], [0.5, 0.76], [0.1, 0.76]], aspect: 6.5 },
        },
      }
      const { wrapper, input } = await mountGrid(defaultPattern, { source, photoUrl: 'blob:photo' })
      const button = wrapper.get('button[aria-label="Compare clue with photo"]')
      expect(button.attributes('aria-pressed')).toBe('false')
      expect(wrapper.find('canvas[aria-label="Photographed clue"]').exists()).toBe(false)

      await button.trigger('click')
      expect(button.attributes('aria-pressed')).toBe('true')
      expect(wrapper.find('canvas[aria-label="Photographed clue"]').exists()).toBe(true)

      pressKey(input, 'Tab')
      await nextTick()
      expect(wrapper.find('canvas[aria-label="Photographed clue"]').exists()).toBe(false)
      expect(button.attributes('disabled')).toBeUndefined()

      await button.trigger('click')
      expect(button.attributes('aria-pressed')).toBe('false')
      expect(button.attributes('disabled')).toBeDefined()
      wrapper.unmount()
    }
    finally {
      vi.stubGlobal('Image', originalImage)
    }
  })

  it('keeps the system keyboard and shows no keypad without a touch screen', async () => {
    const { wrapper, input } = await mountGrid()
    expect(input.hasAttribute('inputmode')).toBe(false)
    expect(wrapper.find('[aria-label="Keyboard"]').exists()).toBe(false)
    wrapper.unmount()
  })

  describe('on touch screens', () => {
    beforeEach(() => {
      vi.spyOn(window, 'matchMedia').mockImplementation(query => Object.assign(new EventTarget(), {
        matches: query === '(pointer: coarse)',
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
      }) as unknown as MediaQueryList)
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    function keypadKey(wrapper: Awaited<ReturnType<typeof mountGrid>>['wrapper'], name: string) {
      return wrapper.get('[aria-label="Keyboard"]').findAll('button').find(button => button.text() === name || button.attributes('aria-label')?.startsWith(name))!
    }

    it('types with the on-screen keypad', async () => {
      const { wrapper, input } = await mountGrid()
      expect(input.getAttribute('inputmode')).toBe('none')
      input.blur()
      const key = (name: string) => keypadKey(wrapper, name)

      await key('C').trigger('click')
      expect(document.activeElement).toBe(input)
      await key('A').trigger('click')
      await key('Delete letter').trigger('click')
      expect(letters(wrapper).slice(0, 3)).toEqual(['C', '', ''])

      await key('Switch direction').trigger('click')
      expect(input.getAttribute('aria-label')).toBe('1 Across, letter 2 of 3, blank')

      await key('Delete letter').trigger('click')
      await key('Switch direction').trigger('click')
      expect(input.getAttribute('aria-label')).toBe('1 Down, letter 1 of 3, blank')
      wrapper.unmount()
    })

    it.each(['Delete letter', 'Switch direction'])('only selects the first cell when %s is pressed before a cell is selected', async (name) => {
      const wrapper = await mountSuspended(CrosswordGrid, {
        props: { grid: createGrid(defaultPattern), clues },
        attachTo: document.body,
      })

      await keypadKey(wrapper, name).trigger('click')
      expect(wrapper.get('input').attributes('aria-label')).toBe('1 Across, letter 1 of 3, blank')
      wrapper.unmount()
    })
  })
})
