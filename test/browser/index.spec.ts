import { expect, test } from '@nuxt/test-utils/playwright'

const samplePuzzleHash = '#W1siQ0EiLDNdLFsxLCJGZWxpbmUgcGV0ICgzKSIsImEiXSxbMSwiUm9hZCB2ZWhpY2xlICgzKSIsImQiXSxbMiwiVW5pdCBvZiB3ZWlnaHQgKDMpIiwiZCJdLFszLCJNb3ZlIHF1aWNrbHkgb24gZm9vdCAoMykiLCJhIl1d'

test('home page', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveScreenshot()
})

test('og image for home page', async ({ page }) => {
  await page.goto('/')
  const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content')
  if (!ogImage) throw new Error('No og:image meta tag found')
  const response = await page.request.get(new URL(ogImage, page.url()).pathname)
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toBe('image/png')
})

test('shows puzzle skeleton before hydration for a shared puzzle hash', async ({ page }) => {
  await page.route('**/_nuxt/*.js', route => route.abort())
  await page.goto(`/${samplePuzzleHash}`, { waitUntil: 'domcontentloaded' })

  await expect(page.locator('html')).toHaveClass(/puzzle-loading/)
  await expect(page.locator('.upload-view')).toBeHidden()
  await expect(page.locator('.puzzle-skeleton')).toBeVisible()
})

test('does not activate puzzle skeleton for non-puzzle hashes', async ({ page }) => {
  await page.route('**/_nuxt/*.js', route => route.abort())
  await page.goto('/#main', { waitUntil: 'domcontentloaded' })

  await expect(page.locator('html')).not.toHaveClass(/puzzle-loading/)
  await expect(page.locator('.upload-view')).toBeVisible()
  await expect(page.locator('.puzzle-skeleton')).toBeHidden()
})

test('hydrates a shared puzzle from the URL hash without warnings', async ({ page }) => {
  const warnings: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') warnings.push(msg.text())
  })

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(`/${samplePuzzleHash}`)

  await expect(page.getByText('Feline pet (3)')).toBeVisible()
  await expect(page.locator('html')).not.toHaveClass(/puzzle-loading/)
  await expect(page.locator('.upload-view')).toHaveCount(0)
  await expect(page.locator('.solve-plate > div').first()).toHaveCSS('animation-name', 'none')
  expect(warnings).toEqual([])
})
