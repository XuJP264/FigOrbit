import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const json = (name) =>
  JSON.parse(readFileSync(new URL('../benchmark/cameras/' + name, import.meta.url), 'utf8'))
const results = json('results.json')
const bootstrap = json('bootstrap.json')
const predictions = json('fixtures/predictions/index.json')
const browser = await chromium.launch()
const errors = [],
  network = []
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 920 } })
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url())
  })
  await page.goto(new URL('../dist/FigOrbit-Cameras.html', import.meta.url).href)
  const $ = (s) => page.locator(s)
  const pairs = results.records.flatMap((r) => r.pairs)
  const rendered = new Set(predictions.map((p) => p.reference))
  assert.equal(await $('.row').count(), pairs.length)
  assert.equal(await $('.row[aria-pressed="true"]').getAttribute('data-id'), '1AO6_x135')
  assert.equal(await $('.frame').count(), 6)
  assert.match(await $('#summary').innerText(), /86\.25%/)
  await $('.frame').first().click()
  await $('#modal img').waitFor()
  await page.keyboard.press('Escape')
  await $('#guide').click()
  assert.match(await $('#modal').innerText(), /20,000/)
  assert.match(await $('#modal').innerText(), /76 个链样本/)
  await $('#close').click()
  await $('#filter').selectOption('render')
  assert.equal(await $('.row').count(), 3)
  await $('#filter').selectOption('')
  for (const p of pairs) {
    await $('.row[data-id="' + p.id + '"]').click()
    const n = rendered.has(p.views[0].filename) ? 6 : 2
    assert.equal(await $('.frame').count(), n)
    assert.ok(
      await $('.frame img').evaluateAll(async (imgs) => {
        await Promise.all(imgs.map((img) => img.decode()))
        return imgs.every((img) => img.naturalWidth > 0)
      })
    )
    for (const [i, m] of [p.independent, p.joint].entries()) {
      const cells = await $('#metrics tbody tr').nth(i).locator('td').allTextContents()
      assert.deepEqual(
        cells.slice(1, 5),
        [...m.absoluteDeg, m.relativeSO3Deg, m.residualDeg].map((v) =>
          Number.isFinite(v) ? v.toFixed(1) + '°' : '—'
        )
      )
      assert.equal(cells[5], m.colors.filter((c) => c.reliable).length + ' / ' + m.colors.length)
    }
  }
  await $('#pdb').selectOption('1AO6')
  assert.equal(await $('.row').count(), 4)
  await $('#next').click()
  await $('#prev').click()
  const [download] = await Promise.all([page.waitForEvent('download'), $('#download').click()])
  assert.deepEqual(JSON.parse(readFileSync(await download.path(), 'utf8')), {
    results,
    bootstrap,
    predictions
  })
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 860 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.equal(await $('#metrics').evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(network, [])
  console.log('PASS offline camera report, all pairs, full data export, 4 viewport widths')
} finally {
  await browser.close()
}
