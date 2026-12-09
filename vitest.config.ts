import { fileURLToPath } from 'node:url'
import { defineConfig, defaultExclude } from 'vitest/config'
import { defineVitestProject } from '@nuxt/test-utils/config'

export default defineConfig({
  test: {
    projects: [
      {
        resolve: {
          // Stands in for the virtual module the Vercel analytics module generates during a build.
          alias: {
            '#vercel-analytics': fileURLToPath(new URL('./test/fixtures/vercel-analytics.ts', import.meta.url)),
          },
        },
        test: {
          name: 'unit',
          exclude: [
            ...defaultExclude,
            'test/browser/**',
            'test/nuxt/**',
          ],
        },
      },
      await defineVitestProject({
        test: {
          name: 'nuxt',
          include: [
            'test/nuxt/**',
          ],
        },
      }),
    ],
  },
})
