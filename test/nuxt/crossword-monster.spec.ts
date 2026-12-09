import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import CrosswordMonster from '~/components/CrosswordMonster.vue'

async function mountGlint() {
  const wrapper = await mountSuspended(CrosswordMonster, { props: { size: 58, glint: true }, attachTo: document.body })
  const glints = () => wrapper.findAll('.glint').map(glint => (glint.element as HTMLElement).style.translate)
  return { wrapper, glints }
}

async function pointAt(clientX: number, clientY: number) {
  window.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY }))
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  await nextTick()
}

describe('CrosswordMonster', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders a plain mark without glints by default', async () => {
    const wrapper = await mountSuspended(CrosswordMonster)
    expect(wrapper.find('img').attributes('width')).toBe('22')
    expect(wrapper.findAll('.glint')).toHaveLength(0)
  })

  it('moves both glints towards the pointer', async () => {
    const { wrapper, glints } = await mountGlint()
    const rest = glints()
    expect(rest[0]).toMatch(/^-\d[\d.]*% -\d[\d.]*%$/)

    await pointAt(400, 0)
    const right = glints()
    expect(right).not.toEqual(rest)
    expect(right[0]).toBe(right[1])
    expect(right[0]).toMatch(/^\d[\d.]*% /)

    await pointAt(-400, 0)
    expect(glints()[0]).toMatch(/^-\d[\d.]*% /)
    wrapper.unmount()
  })

  it('keeps the glints at rest when reduced motion is preferred', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(query => Object.assign(new EventTarget(), {
      matches: query.includes('prefers-reduced-motion: reduce'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
    }) as unknown as MediaQueryList)
    const { wrapper, glints } = await mountGlint()
    const rest = glints()

    await pointAt(400, 0)
    expect(glints()).toEqual(rest)
    wrapper.unmount()
  })
})
