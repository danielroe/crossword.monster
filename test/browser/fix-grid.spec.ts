import { expect, test } from '@nuxt/test-utils/playwright'

const samplePuzzleHash = '#W1siQ0EiLDNdLFsxLCJGZWxpbmUgcGV0ICgzKSIsImEiXSxbMSwiUm9hZCB2ZWhpY2xlICgzKSIsImQiXSxbMiwiVW5pdCBvZiB3ZWlnaHQgKDMpIiwiZCJdLFszLCJNb3ZlIHF1aWNrbHkgb24gZm9vdCAoMykiLCJhIl1d'

for (const [name, options] of [
  ['desktop', { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false }],
  ['mobile', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
] as const) {
  test.describe(name, () => {
    test.use(options)

    test(`keeps the grid in place when opening and closing Fix grid on ${name}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.goto(`/${samplePuzzleHash}`)
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(options.hasTouch)
      await expect(page.getByRole('button', { name: 'Fix grid' })).toBeVisible()

      const before = (await page.locator('.board').boundingBox())!

      await page.getByRole('button', { name: 'Fix grid' }).click()
      await expect(page.getByRole('heading', { name: 'Fix the grid' })).toBeVisible()

      const editing = (await page.locator('.board').boundingBox())!
      expect(editing.x).toBeCloseTo(before.x, 1)
      expect(editing.y).toBeCloseTo(before.y, 1)
      expect(editing.width).toBeCloseTo(before.width, 1)
      expect(editing.height).toBeCloseTo(before.height, 1)

      await page.getByRole('button', { name: 'Cancel' }).click()
      await expect(page.getByRole('button', { name: 'Fix grid' })).toBeVisible()
      await expect(page.locator('.plate-fit > div').first()).toHaveCSS('animation-name', 'none')

      const after = (await page.locator('.board').boundingBox())!
      expect(after.x).toBeCloseTo(before.x, 1)
      expect(after.y).toBeCloseTo(before.y, 1)
      expect(after.width).toBeCloseTo(before.width, 1)
      expect(after.height).toBeCloseTo(before.height, 1)
    })
  })
}

test('resizes the grid dimensions in Fix grid', async ({ page }) => {
  await page.goto(`/${samplePuzzleHash}`)
  await page.getByRole('button', { name: 'Fix grid' }).click()

  await page.getByRole('button', { name: 'Add top row' }).click()
  await page.getByRole('button', { name: 'Add right column' }).click()
  await expect(page.locator('.board > button')).toHaveCount(16)

  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('button', { name: 'Fix grid' })).toBeVisible()
  await expect(page.locator('.board > .cell')).toHaveCount(16)
})

test('paints the photograph in the board and clue lenses', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Choose a photo' }).click()
  await (await chooser).setFiles('test/fixtures/vision/telegraph-app-1.png')
  await expect(page.getByRole('button', { name: 'Fix grid' })).toBeVisible({ timeout: 90_000 })

  const painted = (selector: string) => page.locator(selector).evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    if (!canvas.width || !canvas.height) return false
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let opaque = 0
    let dark = 0
    let light = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3]! < 200) continue
      opaque++
      const brightness = (pixels[i]! + pixels[i + 1]! + pixels[i + 2]!) / 3
      if (brightness < 100) dark++
      if (brightness > 180) light++
    }
    return opaque > 100 && dark > 10 && light > 10
  })

  await page.getByRole('button', { name: 'Fix grid' }).click()
  const boardLens = page.getByRole('switch', { name: 'Lens' })
  await expect(boardLens).toBeEnabled()
  await boardLens.click()
  await expect.poll(() => painted('.solve-plate canvas')).toBe(true)
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.locator('.board > .cell').first().click()
  const clueLens = page.getByRole('button', { name: 'Compare clue with photo' })
  await expect(clueLens).toBeEnabled()
  await clueLens.click()
  await expect.poll(() => painted('canvas[aria-label="Photographed clue"]')).toBe(true)
})
