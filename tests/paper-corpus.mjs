import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Pass local PDF paths. This intentionally reports candidate coverage, not
// correctness. No coordinate requests are necessary for the scan.
const files = process.argv.slice(2)
assert(files.length, 'Pass one or more local PDF files')
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1420, height: 900 } })
  page.setDefaultTimeout(90000)
  const errors = [],
    rows = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  await page.goto(new URL('../dist/FigOrbit.html', import.meta.url).href)
  await page.locator('#labels text').first().waitFor()
  for (const path of files) {
    await page.locator('#paperFile').setInputFiles(path)
    await page.locator('#paper[open]').waitFor()
    await page.locator('#paperProgress').waitFor({ state: 'hidden' })
    const record = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('.paper-hotspot')]
      const rows = [...document.querySelectorAll('.paper-row')]
      return {
        pages: document.querySelectorAll('.paper-page').length,
        candidates: boxes.length,
        linked: boxes.filter((b) => b.dataset.pdb).length,
        review: boxes.filter((b) => !b.dataset.pdb).length,
        valid:
          boxes.length === rows.length &&
          boxes.every((b, i) => {
            const r = b.getBoundingClientRect(),
              p = b.parentNode.getBoundingClientRect()
            return (
              b.dataset.pdb === rows[i].dataset.pdb &&
              r.width > 0 &&
              r.height > 0 &&
              r.left >= p.left - 1 &&
              r.top >= p.top - 1 &&
              r.right <= p.right + 1 &&
              r.bottom <= p.bottom + 1
            )
          }),
        failed:
          !!document.querySelector('[data-error]') ||
          /未识别|pages? skipped/.test(document.querySelector('#paperStatus').textContent)
      }
    })
    assert(record.pages > 0 && record.valid && !record.failed, 'Failed to scan ' + path)
    const { pages, candidates, linked, review } = record
    rows.push({ file: path.split(/[\\/]/).pop(), pages, candidates, linked, review })
  }
  console.table(rows)
  console.log(
    'Reader SHA-256',
    createHash('sha256').update(readFileSync('dist/FigOrbit.html')).digest('hex')
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
