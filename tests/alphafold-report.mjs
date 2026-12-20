import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch()
try {
  for (const width of [1310, 375, 320]) {
    const p = await browser.newPage({ viewport: { width, height: 934 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(
      process.env.FIGORBIT_AF_STUDY ||
        new URL('../dist/alphafold-study/index.html', import.meta.url).href
    )
    const $ = (s) => p.locator(s)
    assert.deepEqual(await $('#stats b').allTextContents(), ['11', '8', '0'])
    assert.equal(await $('details').count(), 16)
    if (width === 1310 && process.env.SHOT) await p.screenshot({ path: process.env.SHOT })
    await $('#group').selectOption('')
    assert.equal(await $('details').count(), 80)
    await $('#filter').selectOption('target')
    assert.equal(await $('details').count(), 30)
    await $('#filter').selectOption('hit')
    await $('#search').fill('M9PNN2')
    assert.equal(await $('details').count(), 1)
    await $('summary').click()
    assert.equal(await $('details article').count(), 2)
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
    await p.close()
    console.log('PASS', width)
  }
} finally {
  await browser.close()
}
