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

  await expect(page.getByRole('switch', { name: 'Lens' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Fix grid' }).click()
  const boardLens = page.getByRole('switch', { name: 'Lens' })
  await expect(boardLens).toBeEnabled()
  await expect(boardLens).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => painted('.solve-plate canvas')).toBe(true)
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.locator('.board > .cell').first().click()
  const clueLens = page.getByRole('button', { name: 'Compare clue with photo' })
  await expect(clueLens).toBeEnabled()
  await clueLens.click()
  await expect.poll(() => painted('canvas[aria-label="Photographed clue"]')).toBe(true)

  await page.reload()
  await page.locator('.board > .cell').first().click()
  await expect(clueLens).toBeEnabled()
  await clueLens.click()
  await expect.poll(() => painted('canvas[aria-label="Photographed clue"]')).toBe(true)

  const storedParts = (scanKey: string) => page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('crossword_scans')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await Promise.all(['meta', 'images'].map(name => new Promise<number>((resolve, reject) => {
        const request = db.transaction(name).objectStore(name).count(id)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })))
    }
    finally {
      db.close()
    }
  }, scanKey)

  await page.getByRole('button', { name: 'Fix grid' }).click()
  await page.getByRole('button', { name: 'Add top row' }).click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.board > .cell')).toHaveCount(240)

  const puzzleUrl = page.url()
  const key = new URL(puzzleUrl).hash.slice(1)
  await expect.poll(() => storedParts(key)).toEqual([1, 1])

  await page.reload()
  await expect(page.locator('.board > .cell')).toHaveCount(240)
  await page.getByRole('button', { name: 'Fix grid' }).click()
  await expect(boardLens).toBeEnabled()
  await expect(boardLens).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => painted('.solve-plate canvas')).toBe(true)
  await page.getByRole('button', { name: 'Cancel' }).click()

  await page.getByRole('button', { name: 'New puzzle' }).click()
  await page.getByRole('button', { name: /recent puzzles/i }).click()
  const dialog = page.getByRole('dialog', { name: 'Recent puzzles' })
  await dialog.getByRole('button', { name: 'Remove from history' }).click()
  await expect(dialog.getByText('Nothing here yet')).toBeVisible()
  await expect.poll(() => storedParts(key)).toEqual([0, 0])
  await dialog.getByRole('button', { name: 'Done' }).click()

  await page.goto(puzzleUrl)
  await page.getByRole('button', { name: 'Fix grid' }).click()
  await expect(page.getByRole('heading', { name: 'Fix the grid' })).toBeVisible()
  await expect(boardLens).toHaveCount(0)
})

test('edits clues, preserves answers, and re-allocates unclaimed clues', async ({ page }) => {
  await page.goto(`/${samplePuzzleHash}`)
  await page.locator('.board > .cell').first().click()
  await page.keyboard.type('CAT')

  await page.getByRole('button', { name: 'Fix clues' }).click()
  await expect(page.getByRole('heading', { name: 'Fix clues' })).toBeVisible()
  await page.locator('#clue-edit-1-across').fill('House cat (3)')
  await page.getByRole('button', { name: 'Done' }).first().click()

  await expect(page.getByText('House cat (3)')).toBeVisible()
  const letters = (await page.locator('.board .cell-letter').allInnerTexts()).slice(0, 3)
  expect(letters).toEqual(['C', 'A', 'T'])

  await page.getByRole('button', { name: 'Fix grid' }).click()
  await page.getByRole('button', { name: 'Add top row' }).click()
  await page.getByRole('button', { name: 'Done' }).click()

  await page.getByRole('button', { name: 'Fix clues' }).click()
  await expect(page.getByRole('heading', { name: 'Unclaimed clues' })).toBeVisible()
  await page.getByLabel('Assign 3 Across to slot').selectOption('4-across')
  await page.getByRole('button', { name: 'Done' }).first().click()

  await page.reload()
  await expect(page.getByText('House cat (3)')).toBeVisible()
  await page.getByRole('button', { name: 'Fix clues' }).click()
  await expect(page.locator('#clue-edit-4-across')).toHaveValue('Move quickly on foot (3)')
  await expect(page.getByLabel('Assign 3 Across to slot')).toHaveCount(0)
})
