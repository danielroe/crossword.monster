import { vercelAnalytics } from '#vercel-analytics'

/** Fetches the Vercel Web Analytics script, which drains the events queued for `beforeSend`. */
export function loadVercelAnalytics() {
  useScript({
    'src': vercelAnalytics.scriptSrc ?? '/_vercel/insights/script.js',
    'data-view-endpoint': vercelAnalytics.viewEndpoint,
    'data-event-endpoint': vercelAnalytics.eventEndpoint,
    'data-session-endpoint': vercelAnalytics.sessionEndpoint,
  })
}
