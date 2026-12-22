import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1410, height: 1060 } })
const summary = JSON.parse(readFileSync('benchmark/multimodal/summary.json'))
const fails = []
page.on('pageerror', (e) => fails.push(e.message))
page.on('request', (r) => {
  if (r.url().startsWith('http')) fails.push('external request')
})
const $ = (s) => page.locator(s)
const decode = () => page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
try {
  await page.goto(pathToFileURL(resolve('.work/fresh/FigOrbit-AI-review.html')).href)
  assert.equal(await $('#list button').count(), 53)
  await decode()
  assert.ok((await $('#cards').textContent()).includes(summary.results.XYZ.percent + '%'))
  await page.screenshot({ path: '.work/ai/report.png' })
  for (const mode of ['new', 'old']) {
    if (mode === 'old') await $('#toggle').click()
    let count = 0
    for (const btn of await $('#list button').all()) {
      await btn.click()
      await decode()
      assert.equal(await $('#original img').count(), 1)
      if (await $('#screen img').count()) count++
    }
    const data = summary[mode === 'old' ? 'baseline' : 'results']
    assert.equal(count, data.XYZ.opened + data.multi.opened)
  }
  for (const choice of ['gain', 'loss']) {
    await $('#filter').selectOption(choice)
    assert.equal(
      await $('#list button').count(),
      summary.paired[choice === 'gain' ? 'gained' : 'lost'] +
        (choice === 'gain' ? summary.results.multi.correct : 0)
    )
  }
  await $('#filter').selectOption('')
  await $('#subset').selectOption('multi')
  assert.equal(await $('#list button').count(), 6)
  await $('#query').fill('4hoi')
  assert.equal(await $('#list button').count(), 1)
  await $('#query').fill('_not_there_')
  assert.equal(await $('#empty').isVisible(), true)
  await $('#query').fill('')
  for (const width of [320, 390, 900, 1120]) {
    await page.setViewportSize({ width, height: 890 })
    const px = await page.evaluate(() => document.documentElement.scrollWidth)
    assert.equal(px, width)
  }
  assert.deepEqual(fails, [])
  console.log('Report UI, both arms, screenshots, filters and mobile widths passed.')
} finally {
  await browser.close()
}
