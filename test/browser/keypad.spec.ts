import { expect, test } from '@nuxt/test-utils/playwright'

const puzzle = 'Mf0oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgNytEJgDAMBNBV7lPBBZzDCaqN9qAm0By6vv6_rcVLv-ABu0MMX5CFPQaY6HYKuzV6hX7hsqFCRzXZIT6WmNb5Aw'

test.use({ viewport: { width: 375, height: 548 }, hasTouch: true, isMobile: true })

test('fits the grid, clue and keypad on a phone screen', async ({ page }) => {
  await page.goto(`/#${puzzle}`)
  const keypad = page.getByRole('group', { name: 'Keyboard' })
  await expect(keypad).toBeVisible()
  await expect(page.getByRole('textbox')).toHaveAttribute('inputmode', 'none')

  const board = (await page.locator('.board').boundingBox())!
  const clue = (await page.locator('.solve-clue').boundingBox())!
  const keys = (await keypad.boundingBox())!
  expect(board.height).toBeGreaterThan(180)
  expect(Math.round(board.width)).toBe(Math.round(board.height))
  expect(board.y + board.height).toBeLessThanOrEqual(clue.y)
  expect(clue.y + clue.height).toBeLessThanOrEqual(keys.y)
  expect(keys.y + keys.height).toBeLessThanOrEqual(548)
})

test('types into the grid with the keypad', async ({ page }) => {
  await page.goto(`/#${puzzle}`)
  const keypad = page.getByRole('group', { name: 'Keyboard' })
  await expect(keypad).toBeVisible()

  for (const letter of 'CAT') {
    await keypad.getByRole('button', { name: letter, exact: true }).tap()
  }
  await keypad.getByRole('button', { name: 'Delete letter' }).tap()

  await expect(page.getByRole('textbox')).toBeFocused()
  await expect(page.getByRole('textbox')).toHaveAttribute('aria-label', '1 Across, letter 3 of 15, blank')
  const letters = await page.locator('.board .cell-letter').allInnerTexts()
  expect(letters.slice(0, 3)).toEqual(['C', 'A', ''])
})
