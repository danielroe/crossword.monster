import { execFile } from 'node:child_process'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'

const execFileAsync = promisify(execFile)

const samplePuzzleHash = '#W1siQ0EiLDNdLFsxLCJGZWxpbmUgcGV0ICgzKSIsImEiXSxbMSwiUm9hZCB2ZWhpY2xlICgzKSIsImQiXSxbMiwiVW5pdCBvZiB3ZWlnaHQgKDMpIiwiZCJdLFszLCJNb3ZlIHF1aWNrbHkgb24gZm9vdCAoMykiLCJhIl1d'

const mimeTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

test.describe('prerendered output', () => {
  let server: Server
  let baseUrl: string

  test.beforeAll(async () => {
    test.setTimeout(120_000)
    await execFileAsync('pnpm', ['build'], { cwd: process.cwd() })

    const publicDir = resolve(process.cwd(), '.output/public')
    server = createServer((req, res) => {
      const pathname = (req.url || '/').split('?')[0]!
      const resolved = resolve(publicDir, pathname === '/' ? 'index.html' : pathname.slice(1))
      const filePath = resolved.startsWith(publicDir) && existsSync(resolved) && !statSync(resolved).isDirectory()
        ? resolved
        : join(publicDir, '404.html')
      res.writeHead(filePath.endsWith('404.html') && pathname !== '/404.html' ? 404 : 200, {
        'content-type': mimeTypes[extname(filePath)] || 'application/octet-stream',
        'cache-control': 'no-store',
      })
      createReadStream(filePath).pipe(res)
    })

    await new Promise<void>(resolveListen => server.listen(0, '127.0.0.1', resolveListen))
    const { port } = server.address() as AddressInfo
    baseUrl = `http://127.0.0.1:${port}`
  })

  test.afterAll(async () => {
    await new Promise<void>(resolveClose => server.close(() => resolveClose()))
  })

  for (const hash of ['', samplePuzzleHash]) {
    test(`renders initial styles inline without blocking CSS: ${hash ? 'puzzle' : 'home'}`, async ({ page }) => {
      await page.route('**/*', (route) => {
        const type = route.request().resourceType()
        return type === 'stylesheet' || type === 'script' ? route.abort() : route.continue()
      })

      await page.goto(`${baseUrl}/${hash}`, { waitUntil: 'domcontentloaded' })

      expect(await page.locator('head > style').count()).toBeGreaterThan(0)
      expect(await page.locator('head > link[rel="stylesheet"]').evaluateAll(links =>
        links.filter(link => !['print', 'not all'].includes((link as HTMLLinkElement).media)).length,
      )).toBe(0)
      await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 19, 24)')

      if (hash) {
        await expect(page.locator('html')).toHaveClass(/puzzle-loading/)
        await expect(page.locator('.upload-view')).toBeHidden()
        await expect(page.locator('.puzzle-skeleton')).toBeVisible()
        await expect(page.locator('.puzzle-skeleton .solve-layout')).toHaveCSS('display', 'grid')
      }
      else {
        await expect(page.locator('html')).not.toHaveClass(/puzzle-loading/)
        await expect(page.locator('.upload-view')).toBeVisible()
        await expect(page.locator('.upload-view')).toHaveCSS('display', 'flex')
        await expect(page.locator('.puzzle-skeleton')).toBeHidden()
      }
    })
  }

  test('serves the app from the service worker offline', async ({ page, context }) => {
    await page.goto(`${baseUrl}/`)
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload()

    await page.evaluate(() => fetch('/tesseract/worker.min.js'))

    await context.setOffline(true)

    await page.reload()
    await expect(page.locator('.upload-view')).toBeVisible()
    expect(await page.evaluate(async () => (await fetch('/tesseract/worker.min.js')).status)).toBe(200)

    await page.goto('about:blank')
    await page.goto(`${baseUrl}/${samplePuzzleHash}`)
    await expect(page.getByText('Feline pet (3)')).toBeVisible()
  })
})
