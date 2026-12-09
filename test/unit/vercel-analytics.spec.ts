// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { getVercelAnalyticsConfig } from '../../modules/vercel-analytics'
import { createVercelAnalyticsScript, loadVercelAnalytics } from '../../app/utils/vercel-analytics'

vi.mock('nuxt/kit', () => ({
  addTemplate: vi.fn(),
  defineNuxtModule: <T>(module: T) => module,
}))

describe('getVercelAnalyticsConfig', () => {
  it('reads the analytics paths from the Vercel client config as paths on the site', () => {
    const clientConfig = JSON.stringify({
      analytics: {
        scriptSrc: 'abc/script.js',
        viewEndpoint: 'abc/view',
        eventEndpoint: 'abc/event',
        sessionEndpoint: '/abc/session',
      },
      speedInsights: { scriptSrc: 'def/script.js', endpoint: 'def/vitals' },
    })

    expect(getVercelAnalyticsConfig(clientConfig)).toEqual({
      scriptSrc: '/abc/script.js',
      viewEndpoint: '/abc/view',
      eventEndpoint: '/abc/event',
      sessionEndpoint: '/abc/session',
    })
  })

  it('returns no paths without a valid client config', () => {
    expect(getVercelAnalyticsConfig(undefined)).toEqual({})
    expect(getVercelAnalyticsConfig('not json')).toEqual({})
    expect(getVercelAnalyticsConfig(JSON.stringify({ analytics: { scriptSrc: '' } }))).toEqual({})
  })
})

describe('the Web Analytics script', () => {
  it('reports to the paths Vercel provides at build time', () => {
    const script = createVercelAnalyticsScript({
      scriptSrc: '/abc/script.js',
      viewEndpoint: '/abc/view',
      eventEndpoint: '/abc/event',
    })

    expect(script.getAttribute('src')).toBe('/abc/script.js')
    expect(script.getAttribute('data-view-endpoint')).toBe('/abc/view')
    expect(script.getAttribute('data-event-endpoint')).toBe('/abc/event')
    expect(script.hasAttribute('data-session-endpoint')).toBe(false)
    expect(script.defer).toBe(true)
  })

  it('falls back to the path a deployment serves the script from', () => {
    expect(createVercelAnalyticsScript({}).getAttribute('src')).toBe('/_vercel/insights/script.js')
  })

  it('is added to the document', () => {
    const append = vi.spyOn(document.head, 'append').mockImplementation(() => {})

    loadVercelAnalytics()

    expect((append.mock.calls[0]?.[0] as HTMLScriptElement).getAttribute('src')).toBe('/_vercel/insights/script.js')
    append.mockRestore()
  })
})
