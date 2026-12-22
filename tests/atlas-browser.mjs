import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import index from '../registry/index.json' with { type: 'json' }
const url = process.env.FIGORBIT_READER_URL || new URL('../dist/FigOrbit.html', import.meta.url).href
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [lang, width] of [
    ['en', 1350],
    ['zh', 375],
    ['en', 320]
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const $ = (s) => page.locator(s)
    const link = new URL(url)
    link.searchParams.set('lang', lang)
    link.hash = 'atlas'
    await page.goto(link.href, { timeout: 75000 })
    await $('#atlas[open]').waitFor()
    await page.waitForFunction(() => document.querySelector('#atlasList article'))
    assert.equal(await $('#atlasList article').count(), index.counts.papers)
    assert.ok((await $('#atlasStats').textContent()).includes(index.counts.views))
    const query = $('#atlasQuery')
    await query.fill('https://doi.org/10.1038/S41467-019-10507-3')
    assert.equal(await $('#atlasList article').count(), 1)
    assert.equal((await $('#atlasList a[href$="/6IV9"]').count()) > 0, true)
    await query.fill(
      'AF-' +
        index.papers
          .flatMap((p) => p.views.flatMap((v) => v.ids))
          .find((id) => id.startsWith('AF-'))
          .substring(3, 9)
    )
    assert.ok(await $('#atlasList a[href*="alphafold.ebi.ac.uk"]').count())
    for (const sel of ['#atlas', '#atlasList', '.atlas-search', '.atlas-actions'])
      assert.ok(await $(sel).evaluate((e) => e.scrollWidth <= e.clientWidth + 1), sel + ' ' + width)
    await query.fill('unrecognized paper')
    assert.equal(await $('#atlasList article').count(), 0)
    await $('#atlasClose').click()
    await $('#atlasOpen').click()
    await Promise.all([page.waitForEvent('filechooser'), $('#atlasUpload').click()])
    assert.deepEqual(errors, [])
    console.log('PASS DOI, PDB and AF links, PDF picker, layout', lang, width)
    await page.close()
  }
} finally {
  await browser.close()
}
