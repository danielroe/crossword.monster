import type { Page } from '@playwright/test'
import { expect, test } from '@nuxt/test-utils/playwright'

// 5x5 grid with a black cross, and a 7x7 grid with a black cross.
const firstPuzzle = 'MLygIQBCQdbzSywqyi9XyC9IzcvMS1fQMNZkYPDLL1FIKi2uVNAwBfLCE9NTiyASHvk5KQr5eQol-QoaJpoA'
const secondPuzzle = 'MPzYECAAAAIEQdRzLsovLi7PL0pRSMzLzE3MUdAw1mRgcErMy1YoSyzNKVHQMAXynfPT0lJTFcpSi4tToUpcy1LzMvPSFXJTQZrMNAE'

async function fillFirstWord(page: Page) {
  await page.getByRole('textbox').focus()
  await page.keyboard.type('CAT')
  await expect.poll(async () => (await page.locator('.board .cell-letter').allInnerTexts()).filter(Boolean).join('')).toBe('CAT')
}

test('reopens a puzzle from history with its answers', async ({ page }) => {
  await page.goto(`/#${firstPuzzle}`)
  await expect(page.getByRole('textbox')).toBeVisible()
  await fillFirstWord(page)

  await page.goto(`/#${secondPuzzle}`)
  await expect(page.getByText('Coffee vessel (3)')).toBeVisible()

  await page.goto('/')
  await page.getByRole('button', { name: /recent puzzles/i }).click()

  const dialog = page.getByRole('dialog', { name: 'Recent puzzles' })
  await expect(dialog.getByRole('listitem')).toHaveCount(2)

  const savedLink = await page.evaluate((other) => {
    const entries = JSON.parse(localStorage.getItem('puzzle_history') ?? '[]') as { data: string }[]
    return entries.map(entry => entry.data).find(data => data !== other) ?? ''
  }, secondPuzzle)

  await dialog.getByRole('button', { name: /^5 × 5/ }).click()
  await expect(page).toHaveURL(new RegExp(`#${savedLink}$`))

  const letters = (await page.locator('.board .cell-letter').allInnerTexts()).filter(Boolean)
  expect(letters).toEqual(expect.arrayContaining(['C', 'A', 'T']))
  expect(letters).toHaveLength(3)
})

test('leaves room for the focus ring on a history entry', async ({ page }) => {
  await page.goto(`/#${firstPuzzle}`)
  await expect(page.getByRole('textbox')).toBeVisible()
  await page.goto('/')
  await page.getByRole('button', { name: /recent puzzles/i }).click()

  const dialog = page.getByRole('dialog', { name: 'Recent puzzles' })
  const gaps = await dialog.getByRole('list').evaluate((element) => {
    const listBox = element.getBoundingClientRect()
    const scrollPort = {
      top: listBox.top + element.clientTop,
      left: listBox.left + element.clientLeft,
      bottom: listBox.top + element.clientTop + element.clientHeight,
      right: listBox.left + element.clientLeft + element.clientWidth,
    }

    return [...element.querySelectorAll('button')].map((button) => {
      const box = button.getBoundingClientRect()
      return Math.min(
        box.top - scrollPort.top,
        box.left - scrollPort.left,
        scrollPort.bottom - box.bottom,
        scrollPort.right - box.right,
      )
    })
  })

  // :focus-visible draws a 2px outline 2px outside the focused element.
  for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(4)
})

test('removes a puzzle from history', async ({ page }) => {
  await page.goto(`/#${firstPuzzle}`)
  await expect(page.getByRole('textbox')).toBeVisible()
  await page.goto('/')

  await page.getByRole('button', { name: /recent puzzles/i }).click()
  const dialog = page.getByRole('dialog', { name: 'Recent puzzles' })
  await dialog.getByRole('button', { name: 'Remove from history' }).click()

  await expect(dialog.getByText('Nothing here yet')).toBeVisible()
  await expect(page.getByRole('button', { name: 'HISTORY' })).toHaveCount(0)
})
