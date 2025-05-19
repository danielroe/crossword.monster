import { defineConfig, defaultExclude } from 'vitest/config'
import { defineVitestProject } from '@nuxt/test-utils/config'

export default defineConfig({
  test: {
    workspace: [
      {
        test: {
          name: 'unit',
          exclude: [
            ...defaultExclude,
            'test/browser/**',
            'test/nuxt/**',
          ],
        },
      },
      defineVitestProject({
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
