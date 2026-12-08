import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import App from '~/app.vue'
import ImageUpload from '~/components/ImageUpload.vue'
import type { Crossword } from '#shared/types/grid'

const puzzle: Crossword = {
  grid: [
    [{ row: 0, col: 0, isBlack: false, number: 1 }, { row: 0, col: 1, isBlack: false }],
    [{ row: 1, col: 0, isBlack: false }, { row: 1, col: 1, isBlack: false }],
  ],
  clues: [{ number: 1, direction: 'across', text: 'Clue (2)' }],
}

const stubs = { CrosswordProcessor: true, CrosswordGrid: true, GridEditor: true }

let reported: unknown[][]

function captureAnalytics() {
  reported = []
  window.va = (...args: unknown[]) => {
    reported.push(args)
  }
}

/** The event most recently reported, which is what each action is expected to leave behind. */
function lastReported() {
  return reported.at(-1)
}

beforeEach(() => {
  // The photo preview hands a happy-dom Blob to the URL implementation node provides.
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})

async function mountWithPhoto() {
  const wrapper = await mountSuspended(App, { global: { stubs } })
  wrapper.findComponent(ImageUpload).vm.$emit('uploaded', new Blob(['photo']))
  await nextTick()
  return wrapper
}

afterEach(() => {
  delete window.va
  vi.restoreAllMocks()
})

describe('analytics events', () => {
  it('reports a scanned puzzle with its size and clue count', async () => {
    captureAnalytics()
    const wrapper = await mountWithPhoto()

    wrapper.findComponent({ name: 'CrosswordProcessor' }).vm.$emit('processed', puzzle)
    await nextTick()

    expect(lastReported()).toEqual(['event', { name: 'puzzle scanned', data: { size: '2x2', clues: 1 } }])
    wrapper.unmount()
  })

  it('reports a scan that failed', async () => {
    captureAnalytics()
    const wrapper = await mountWithPhoto()

    wrapper.findComponent({ name: 'CrosswordProcessor' }).vm.$emit('error', 'Could not find a grid')
    await nextTick()

    expect(lastReported()).toEqual(['event', { name: 'scan failed' }])
    wrapper.unmount()
  })

  it('reports a grid the solver edited', async () => {
    captureAnalytics()
    const wrapper = await mountWithPhoto()
    wrapper.findComponent({ name: 'CrosswordProcessor' }).vm.$emit('processed', puzzle)
    await nextTick()

    wrapper.findComponent({ name: 'CrosswordGrid' }).vm.$emit('edit')
    await nextTick()
    wrapper.findComponent({ name: 'GridEditor' }).vm.$emit('save', puzzle.grid)
    await nextTick()

    expect(lastReported()).toEqual(['event', { name: 'grid edited' }])
    wrapper.unmount()
  })

  it('reports a puzzle that was shared', async () => {
    captureAnalytics()
    const wrapper = await mountWithPhoto()
    wrapper.findComponent({ name: 'CrosswordProcessor' }).vm.$emit('processed', puzzle)
    await nextTick()

    wrapper.findComponent({ name: 'CrosswordGrid' }).vm.$emit('share')
    await nextTick()

    expect(lastReported()).toEqual(['event', { name: 'puzzle shared' }])
    wrapper.unmount()
  })
})

describe('opening a shared puzzle', () => {
  it('reports the link that carried a puzzle', async () => {
    captureAnalytics()
    const wrapper = await mountSuspended(App, { global: { stubs } })

    await useRouter().replace({ hash: `#${encodeCrosswordData(puzzle.grid, puzzle.clues)}` })
    await nextTick()

    expect(lastReported()).toEqual(['event', { name: 'shared puzzle opened' }])
    wrapper.unmount()
  })
})
