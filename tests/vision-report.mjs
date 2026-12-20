import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
const browser = await chromium.launch()
const url =
  process.env.FIGORBIT_STUDY_URL || new URL('../dist/vision-study/index.html', import.meta.url).href
try {
  for (const width of [1320, 375, 320]) {
    const p = await browser.newPage({ viewport: { width, height: 940 } })
    p.setDefaultTimeout(5000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const $ = (s) => p.locator(s)
    await p.goto(url)
    assert.equal(await $('#papers article').count(), 46)
    assert.deepEqual(await $('#flow b').allTextContents(), ['30', '21', '7', '6'])
    assert.match(await $('#pendingNote').textContent(), /14 个停在待确认.*13 个.*答对 4 个/)
    if (process.env.REPORT_SHOT && width === 1320) await p.screenshot({ path: process.env.REPORT_SHOT })
    await $('#expand').click()
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= window.innerWidth), 'width ' + width)
    await $('#links').click()
    assert.equal(await $('#papers article').count(), 37)
    await $('#filter').selectOption('wrong')
    assert.equal(await $('#papers article').count(), 7)
    await $('#search').fill('6R82')
    assert.equal(await $('#papers article').count(), 2)
    await $('#targets').click()
    for (const [group, total, hit] of [
      ['G', 27, 3],
      ['H', 19, 3],
      ['all', 46, 6]
    ]) {
      await $('[data-set="' + group + '"]').click()
      assert.equal(await $('#papers article').count(), total)
      assert.equal(await $('#flow b').last().textContent(), String(hit))
    }
    if (width > 800) {
      const [download] = await Promise.all([p.waitForEvent('download'), $('#download').click()])
      assert.equal(download.suggestedFilename(), 'FigOrbit-vision-study.json')
    }
    assert.deepEqual(errors, [])
    await p.close()
    console.log('PASS study filters and responsive layout', width)
  }
} finally {
  await browser.close()
}
