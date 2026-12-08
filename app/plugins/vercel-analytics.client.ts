import { toAnonymousEvent } from '~/utils/analytics'

declare global {
  interface Window {
    va?: (...args: unknown[]) => void
    vaq?: unknown[][]
  }
}

export default defineNuxtPlugin({
  name: 'vercel-analytics',
  setup(nuxtApp) {
    if (!useRuntimeConfig().public.vercelAnalytics) {
      return
    }
    // The script arrives once the page is interactive, so events reported before then wait in this queue.
    window.va ||= function (...params) {
      (window.vaq ||= []).push(params)
    }
    window.va('beforeSend', toAnonymousEvent)

    onNuxtReady(async () => {
      const { loadVercelAnalytics } = await import('~/utils/vercel-analytics')
      nuxtApp.runWithContext(loadVercelAnalytics)
    })
  },
})
