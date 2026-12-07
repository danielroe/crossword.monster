import { copyFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { defineNuxtModule } from 'nuxt/kit'

/** Resolved through `tesseract.js` so the core build matches the worker script it loads. */
const tesseractAssets: [source: string, target: string][] = [
  ['./dist/worker.min.js', 'tesseract/worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract/core/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract/core/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js'],
]

const projectAssets: [source: string, target: string][] = [
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'tesseract/lang/eng.traineddata.gz'],
]

function copies(resolveFrom: NodeRequire, assets: [source: string, target: string][]) {
  return assets.map(([source, target]) => [resolveFrom.resolve(source), target] as const)
}

export default defineNuxtModule({
  meta: { name: 'tesseract-assets' },
  setup(_options, nuxt) {
    nuxt.hook('build:before', async () => {
      const projectRequire = createRequire(pathToFileURL(join(nuxt.options.rootDir, 'package.json')))
      const tesseractRequire = createRequire(projectRequire.resolve('tesseract.js/package.json'))
      const publicDir = resolve(nuxt.options.rootDir, nuxt.options.dir.public ?? 'public')
      await Promise.all([
        ...copies(tesseractRequire, tesseractAssets),
        ...copies(projectRequire, projectAssets),
      ].map(async ([source, target]) => {
        const destination = join(publicDir, target)
        await mkdir(dirname(destination), { recursive: true })
        await copyFile(source, destination)
      }))
    })
  },
})
