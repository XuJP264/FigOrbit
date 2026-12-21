// Replay the existing annotated paper set in a browser. An ID reaches the
// scorer only after clicking the figure once and rendering a model. The
// labels are never passed to the app. This is a regression check, not a new
// holdout. Use a directory of local copies and the coordinate cache from scan.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { digest } from '../data.js'
import { pairPanels } from '../metrics.js'
import assert from 'node:assert/strict'
const [dir, cache, output] = process.argv.slice(2)
assert(dir && cache && output, 'Pass the paper directory, CIF cache and output file')
const papers = JSON.parse(readFileSync('benchmark/vision/targets.json'))
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const file = 'dist/FigOrbit.html'
const report = {
  reader: digest(readFileSync(file)),
  chromium: browser.version(),
  coordinates: {},
  views: []
}
try {
  const page = await browser.newPage({ viewport: { width: 1410, height: 950 } })
  const errors = []
  let allow = false
  page.setDefaultTimeout(65000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(/^https?:/, async (route) => {
    const req = route.request()
    const id = req.url().match(/^https:\/\/files\.rcsb\.org\/download\/([0-9a-zA-Z_]+)\.cif$/)?.[1]
    if (!allow || req.method() !== 'GET' || !id) {
      errors.push('Unexpected request')
      return route.abort()
    }
    const f = join(cache, id + '.cif')
    if (!existsSync(f)) {
      errors.push('Missing cached coordinates for ' + id)
      return route.abort()
    }
    const body = readFileSync(f)
    report.coordinates[id] = digest(body)
    return route.fulfill({
      body,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'chemical/x-cif' }
    })
  })
  const $ = (s) => page.locator(s)
  await page.goto(new URL('../../dist/FigOrbit.html', import.meta.url).href)
  await $('#labels text').first().waitFor()
  for (const ref of papers) {
    const buffer = readFileSync(join(dir, ref.file))
    assert.equal(digest(buffer), ref.sha256)
    await $('#paperFile').setInputFiles({ name: 'article.pdf', mimeType: 'application/pdf', buffer })
    await $('#paperMark:enabled').waitFor()
    assert.equal(await $('.paper-page').count(), ref.pages)
    assert.equal(await $('[data-error]').count(), 0)
    assert.doesNotMatch(await $('#paperStatus').textContent(), /skipped|未识别/)
    for (let n = 1; n <= ref.pages; n++) {
      const targets = ref.targets.filter((v) => v.page === n)
      if (!targets.length) continue
      const buttons = $('[data-page="' + n + '"] .paper-hotspot')
      const boxes = await buttons.evaluateAll((bs) =>
        bs.map((b) => ({
          rect: ['left', 'top', 'width', 'height'].map(
            (k) => +(parseFloat(b.style[k]) / 100).toFixed(6)
          ),
          action: b.dataset.action
        }))
      )
      const edges = pairPanels(targets, boxes)
      for (const [i, t] of targets.entries()) {
        if (!t.id) continue
        const edge = edges[i]
        const view = {
          paper: ref.file,
          page: n,
          figure: t.figure,
          reference: t.id,
          action: 'miss',
          model: '',
          correct: false
        }
        if (edge) {
          const b = buttons.nth(edge.j)
          view.action = boxes[edge.j].action
          allow = true
          await b.click()
          const dock = $('#paperDock:is([data-state=ready],[data-state=error],[data-state=review])')
          await dock.waitFor()
          view.state = await dock.getAttribute('data-state')
          if (view.state === 'ready') {
            await $('#paperViewport canvas').first().waitFor()
            assert(await $('#paperEvidence').isHidden())
            view.model = await $('#paperEdit strong').textContent()
            view.correct = view.model === t.id
            const chain = $('#paperChain')
            if (await chain.isVisible()) {
              const active = await chain.getAttribute('data-chain')
              view.chain = active || 'all'
              await chain.click()
              assert.notEqual(await chain.getAttribute('data-chain'), active)
              await chain.click()
              assert.equal(await chain.getAttribute('data-chain'), active)
            }
            assert.equal(await $('#paperSuggestion').isVisible(), view.action === 'preview')
          }
          await $('#paperReturn').click()
          allow = false
        }
        report.views.push(view)
        console.log(view.paper, n, t.figure, t.id, view.action, view.model, view.correct)
      }
    }
    await $('#paper .close').click()
    assert.deepEqual(errors, [])
    assert.equal(report.reader, digest(readFileSync(file)))
    writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
  }
  for (const action of ['open', 'preview', 'info', 'miss']) {
    const group = report.views.filter((v) => v.action === action)
    console.log(action, group.length, 'correct', group.filter((v) => v.correct).length)
  }
  console.log({
    total: report.views.length,
    found: report.views.filter((v) => v.action !== 'miss').length,
    opened: report.views.filter((v) => v.model).length,
    correct: report.views.filter((v) => v.correct).length
  })
} finally {
  await browser.close()
}
