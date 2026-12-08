import { afterEach, describe, expect, it, vi } from 'vitest'
import { toAnonymousEvent, trackEvent } from '../../app/utils/analytics'

const ORIGIN = 'https://crossword.monster'
const PUZZLE = '#WzpbWzEsMV0sMV0'

function reported(path: string) {
  return toAnonymousEvent({ type: 'pageview' as const, url: `${ORIGIN}${path}` })?.url
}

describe('toAnonymousEvent', () => {
  it('reports a page view without a shared puzzle or query', () => {
    expect(reported('/')).toBe(`${ORIGIN}/`)
    expect(reported(`/${PUZZLE}`)).toBe(`${ORIGIN}/`)
    expect(reported(`/?utm_source=x${PUZZLE}`)).toBe(`${ORIGIN}/`)
  })

  it('reports a custom event without a shared puzzle or query', () => {
    expect(toAnonymousEvent({ type: 'event', url: `${ORIGIN}${PUZZLE}`, name: 'puzzle shared' })).toEqual({
      type: 'event',
      url: `${ORIGIN}/`,
      name: 'puzzle shared',
    })
  })

  it('keeps the rest of the event', () => {
    expect(toAnonymousEvent({ type: 'pageview', url: `${ORIGIN}/#abc`, extra: 1 })).toEqual({ type: 'pageview', url: `${ORIGIN}/`, extra: 1 })
  })

  it('drops an event whose URL cannot be read', () => {
    expect(toAnonymousEvent({ type: 'pageview', url: 'not a url' })).toBeNull()
  })

  it('drops every other kind of event', () => {
    expect(toAnonymousEvent({ type: 'session', url: `${ORIGIN}/` })).toBeNull()
  })
})

describe('trackEvent', () => {
  const calls: unknown[][] = []

  afterEach(() => {
    calls.length = 0
    vi.unstubAllGlobals()
  })

  function analyticsWindow() {
    vi.stubGlobal('window', { va: (...args: unknown[]) => calls.push(args) })
  }

  it('reports an event with its data', () => {
    analyticsWindow()
    trackEvent({ name: 'puzzle scanned', data: { size: '15x15', clues: 32 } })
    expect(calls).toEqual([['event', { name: 'puzzle scanned', data: { size: '15x15', clues: 32 } }]])
  })

  it('reports an event without data', () => {
    analyticsWindow()
    trackEvent({ name: 'puzzle shared' })
    expect(calls).toEqual([['event', { name: 'puzzle shared' }]])
  })

  it('reports nothing when analytics never loaded', () => {
    vi.stubGlobal('window', {})
    trackEvent({ name: 'puzzle shared' })
    expect(calls).toEqual([])
  })
})
