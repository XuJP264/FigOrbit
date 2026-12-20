import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch()
try {
  for (const width of [1280, 375, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 940 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(
      process.env.FIGORBIT_CONTEXT_STUDY ||
        new URL('../dist/context-study/index.html', import.meta.url).href
    )
    const $ = (s) => page.locator(s)
    assert.deepEqual(errors, [])
    assert.equal(await $('details').count(), 20)
    assert.match(await $('#rate').textContent(), /^8.0%/)
    if (process.env.SHOT && width === 1280) await page.screenshot({ path: process.env.SHOT })
    await $('#filter').selectOption('success')
    assert.equal(await $('details').count(), 1)
    await $('summary').click()
    assert.equal(await $('article.ok').count(), 2)
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    await $('[data-id="current"]').click()
    assert.equal(await $('details').count(), 30)
    await $('#search').fill('Q8TDW7')
    assert.equal(await $('details').count(), 1)
    await $('[data-id="revised"]').click()
    assert.match(await $('#rate').textContent(), /^31.7%/)
    await $('[data-id="previous"]').click()
    assert.equal(await $('details').count(), 16)
    await $('#filter').selectOption('extra')
    assert.equal(await $('details').count(), 1)
    assert.deepEqual(errors, [])
    console.log('PASS report', width)
    await page.close()
  }
} finally {
  await browser.close()
}
