import { vercelAnalytics } from '#vercel-analytics'

/**
 * The Web Analytics script tag for the paths Vercel provides at build time, pointing at the path it
 * serves from a deployment when the build supplied none.
 */
export function createVercelAnalyticsScript(analytics: typeof vercelAnalytics = vercelAnalytics) {
  const script = document.createElement('script')
  script.defer = true
  script.src = analytics.scriptSrc ?? '/_vercel/insights/script.js'
  const endpoints = {
    'data-view-endpoint': analytics.viewEndpoint,
    'data-event-endpoint': analytics.eventEndpoint,
    'data-session-endpoint': analytics.sessionEndpoint,
  }
  for (const [attribute, endpoint] of Object.entries(endpoints)) {
    if (endpoint) {
      script.setAttribute(attribute, endpoint)
    }
  }
  return script
}

/** Loads the Web Analytics script, which drains the events queued for `beforeSend`. */
export function loadVercelAnalytics() {
  document.head.append(createVercelAnalyticsScript())
}
