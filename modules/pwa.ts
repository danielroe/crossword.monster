import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { generateClassicSW } from '@vite-pwa/workbox-build'
import { defineNuxtModule, useLogger } from 'nuxt/kit'

/**
 * Generates the service worker that keeps the prerendered site working offline, and gives each generated page the
 * script that registers it.
 *
 * Runs on `build:prerender:done` so the precache manifest covers every prerendered route.
 */
export default defineNuxtModule({
  meta: { name: 'pwa' },
  setup(_options, nuxt) {
    if (nuxt.options.dev) return

    const htmlFiles = new Set<string>()

    nuxt.hook('build:prerender:route', (route) => {
      if (route.fileName?.endsWith('.html')) htmlFiles.add(route.fileName)
    })

    nuxt.hook('build:prerender:done', async () => {
      if (!htmlFiles.size) return

      const publicDir = resolve(nuxt.options.rootDir, nuxt.options.nitro.output?.dir || '.output', 'public')
      const logger = useLogger('pwa')

      const register = `<script>
if ('serviceWorker' in navigator) {
  const controlled = Boolean(navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (controlled) window.dispatchEvent(new Event('pwa:update-ready'))
  })
  navigator.serviceWorker.register('${nuxt.options.app.baseURL}sw.js')
}
</script>`
      for (const fileName of htmlFiles) {
        const filePath = join(publicDir, fileName)
        const html = await readFile(filePath, 'utf-8')
        await writeFile(filePath, html.replace('</head>', `${register}</head>`))
      }

      const { count, size, warnings } = await generateClassicSW({
        logLevel: 'silent',
        globDirectory: publicDir,
        globPatterns: ['**/*.{js,css,woff2,html,json,svg,png,ico,webmanifest,txt}'],
        globIgnores: ['tesseract/**'],
        swDest: join(publicDir, 'sw.js'),
        inlineWorkboxRuntime: true,
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        navigateFallback: '/',
        dontCacheBustURLsMatching: /^_nuxt\//,
        manifestTransforms: [async entries => ({
          manifest: entries.map(entry => entry.url === 'index.html' ? { ...entry, url: '/' } : entry),
          warnings: [],
        })],
        // A browser only fetches one of Tesseract's ~4 MB core builds, on the first scan.
        runtimeCaching: [
          {
            urlPattern: /\/tesseract\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tesseract',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      })

      for (const warning of warnings) logger.warn(warning)
      logger.info(`Precached ${count} files (${Math.round(size / 1024)} kB) for offline use`)
    })
  },
})
