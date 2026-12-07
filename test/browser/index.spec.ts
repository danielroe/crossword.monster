import { expect, test } from '@nuxt/test-utils/playwright'

test('home page', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveScreenshot()
})

test('og image for home page', async ({ page }) => {
  await page.goto('/')
  const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content')
  if (!ogImage) throw new Error('No og:image meta tag found')
  await page.goto(new URL(ogImage, page.url()).pathname)
  await expect(page).toHaveScreenshot()
})
