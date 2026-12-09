type ScanEvent = { name: 'puzzle scanned', data: { size: string, clues: number } }

/** The custom events the site reports. Vercel tracks at most two properties on an event. */
export type AnalyticsEvent = ScanEvent | { name: 'scan failed' | 'shared puzzle opened' | 'puzzle shared' | 'grid edited' | 'clues edited' }

/** Reports a custom event to Vercel Web Analytics, which production deployments load. */
export function trackEvent(event: AnalyticsEvent) {
  if (typeof window === 'undefined') return
  window.va?.('event', event)
}

/**
 * A Vercel Web Analytics event as it is reported: a page view or custom event with its URL cut down
 * to the path, and any other event, or any URL that cannot be read, dropped.
 *
 * A shared puzzle lives in the URL fragment, so the fragment is never part of a reported event.
 */
export function toAnonymousEvent<T extends { type: string, url: string }>(event: T): T | null {
  if (event.type !== 'pageview' && event.type !== 'event') {
    return null
  }
  try {
    const url = new URL(event.url)
    return { ...event, url: `${url.origin}${url.pathname}` }
  }
  catch {
    return null
  }
}
