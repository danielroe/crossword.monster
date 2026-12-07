import { expect, test } from '@nuxt/test-utils/playwright'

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
