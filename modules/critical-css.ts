import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import Beasties from 'beasties'
import { defineNuxtModule } from 'nuxt/kit'

export default defineNuxtModule({
  meta: { name: 'critical-css' },
  setup(_options, nuxt) {
    if (nuxt.options.dev) return

    nuxt.options.features.inlineStyles = false

    const htmlFiles = new Set<string>()

    nuxt.hook('build:prerender:route', (route) => {
      if (route.fileName?.endsWith('.html')) htmlFiles.add(route.fileName)
    })

    nuxt.hook('build:prerender:done', async () => {
      if (!htmlFiles.size) return

      const outputDir = resolve(nuxt.options.rootDir, nuxt.options.nitro.output?.dir || '.output')
      const publicDir = resolve(outputDir, 'public')

      const beasties = new Beasties({
        path: publicDir,
        publicPath: nuxt.options.app.baseURL || '/',
        inlineFonts: true,
        preloadFonts: false,
        preload: 'media',
        pruneSource: false,
        allowRules: [/puzzle-loading/],
        logLevel: 'warn',
      })

      for (const fileName of htmlFiles) {
        const filePath = join(publicDir, fileName)
        const html = await readFile(filePath, 'utf-8')
        const processed = await beasties.process(html)
        await writeFile(filePath, processed)
      }
    })
  },
})
