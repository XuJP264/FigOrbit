import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const url = process.env.FIGORBIT_READER_URL || new URL('../dist/FigOrbit.html', import.meta.url).href
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1390, height: 920 } })
  const errors = [],
    requested = []
  page.setDefaultTimeout(60000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith(url) && /^https?:/.test(r.url())) requested.push([r.method(), r.url()])
  })
  const $ = (s) => page.locator(s)
  await page.goto(url + '#paper')
  await $('#paper[open]').waitFor()
  await $('#paperMark:enabled').waitFor()
  const real = process.env.FIGORBIT_VISION_PDF
  if (real) {
    await $('#paperFile').setInputFiles({
      name: 'article.pdf',
      mimeType: 'application/pdf',
      buffer: readFileSync(real)
    })
    await $('#paperTitle').filter({ hasText: 'article.pdf' }).waitFor()
    await $('#paperMark:enabled').waitFor()
  }
  assert.equal(requested.length, 0)
  const btn = $('#paperCompare')
  if (!real) {
    await btn.click()
    await btn.click()
    assert.equal(await btn.getAttribute('data-state'), 'idle')
    assert.match(await $('#paperCompareInfo').textContent(), /Stopped/)
  }
  await btn.click()
  await $('#paperCompare[data-state=done]').waitFor()
  assert.ok(
    Number(await btn.getAttribute('data-checked')) >= 2,
    await $('#paperCompareInfo').textContent()
  )
  const candidates = await $('.paper-hotspot').evaluateAll((bs) =>
    bs.map((b) => JSON.parse(b.dataset.projections || '[]'))
  )
  assert.ok(candidates.some((arr) => arr.length >= 2))
  const index = candidates.findIndex((arr) => arr.length >= 2)
  if (await $('.paper-hotspot').nth(index).getAttribute('data-pdb')) {
    await $('.paper-hotspot').nth(index).click()
    await $('#paperDock[data-state=ready]').waitFor()
    await $('#paperEdit').click()
  } else await $('.paper-hotspot').nth(index).click()
  await $('#paperRanking button').first().waitFor()
  const alt = $('#paperRanking button').nth(1)
  assert.equal(await $('#paperRanking button').count(), candidates[index].length)
  assert.ok(
    await alt.locator('canvas').evaluate((c) =>
      c
        .getContext('2d')
        .getImageData(0, 0, c.width, c.height)
        .data.some((v) => v > 0)
    )
  )
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
  await alt.click()
  assert.equal(await $('#paperId').inputValue(), candidates[index][1][0])
  await page.setViewportSize({ width: 380, height: 790 })
  assert.ok(await $('#paperEvidence').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
  await $('#paper .close').click()
  assert.deepEqual(errors, [])
  if (real) {
    assert.ok(requested.length > 0)
    for (const [method, path] of requested) {
      assert.equal(method, 'GET')
      assert.match(path, /^https:\/\/files\.rcsb\.org\/download\/[0-9A-Za-z_]+\.cif$/)
    }
  } else assert.deepEqual(requested, [])
  console.log(
    'PASS',
    real ? 'real PDF with public coordinate requests' : 'offline sample with cancel/restart',
    candidates.length,
    'regions, projections',
    candidates.flat().length
  )
} finally {
  await browser.close()
}
