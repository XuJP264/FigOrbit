// Standalone end-to-end scan. Only public coordinate GETs are allowed.
// Inference never receives the paper filename, the selection or the labels.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve, basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { digest } from '../data.js'
const [html, out, dir, ...files] = process.argv.slice(2)
if (!files.length)
  throw Error('Usage: node benchmark/vision/scan.mjs reader.html out.json cache-dir *.pdf')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1420, height: 900 } })
  const errors = [],
    papers = []
  const reader = digest(readFileSync(html))
  let network = false
  const coordinates = {}
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(/^https?:/, async (route) => {
    const req = route.request()
    const m = req
      .url()
      .match(/^https:\/\/files\.rcsb\.org\/download\/([1-9][a-zA-Z\d]{3}|pdb_[a-z\d]{8})\.cif$/)
    if (!network || !m || req.method() !== 'GET') {
      errors.push('Unexpected outgoing request')
      return route.abort()
    }
    const file = join(dir, m[1] + '.cif')
    try {
      if (!existsSync(file)) {
        const response = await route.fetch({ timeout: 18500, maxRedirects: 0 })
        if (!response.ok()) throw Error('Unavailable')
        const bytes = await response.body()
        if (bytes.length > 35 * 1024 * 1024 || !bytes.toString('ascii', 0, 12).startsWith('data_'))
          throw Error('Invalid CIF')
        writeFileSync(file, bytes)
      }
      const bytes = readFileSync(file)
      coordinates[m[1]] = digest(bytes)
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*', 'content-type': 'chemical/x-cif' },
        body: bytes
      })
    } catch {
      coordinates[m[1]] = null
      return route.abort()
    }
  })
  page.setDefaultTimeout(180000)
  await page.goto(pathToFileURL(resolve(html)).href)
  await page.locator('#labels text').first().waitFor()
  for (const file of files) {
    const bytes = readFileSync(file)
    const since = Date.now()
    await page
      .locator('#paperFile')
      .setInputFiles({ name: 'article.pdf', mimeType: 'application/pdf', buffer: bytes })
    await page.locator('#paper[open]').waitFor()
    await page.locator('#paperProgress').waitFor({ state: 'hidden' })
    const pages = await page.locator('.paper-page').count()
    if (
      !pages ||
      (await page.locator('[data-error]').count()) ||
      /未识别|pages? skipped/.test(await page.locator('#paperStatus').textContent())
    )
      throw Error('Scan failed')
    const scan = () =>
      page.locator('.paper-hotspot').evaluateAll((bs) =>
        bs.map((b) => ({
          page: +b.closest('[data-page]').dataset.page,
          rect: ['left', 'top', 'width', 'height'].map(
            (k) => +(parseFloat(b.style[k]) / 100).toFixed(6)
          ),
          id: b.dataset.pdb,
          reason: b.dataset.reason || '',
          source: b.dataset.source || '',
          vision: b.dataset.vision === 'true',
          mark: b.dataset.mark || '',
          projections: JSON.parse(b.dataset.projections || '[]'),
          review: b.dataset.review || ''
        }))
      )
    const local = await scan()
    network = true
    if (await page.locator('#paperCompare').isEnabled()) {
      await page.locator('#paperCompare').click()
      await page
        .locator('#paperCompare[data-state="done"]')
        .waitFor({ state: 'attached', timeout: 420000 })
      if ((await page.locator('#paperCompare').getAttribute('data-checked')) === null)
        throw Error('Projection run interrupted')
    }
    network = false
    if (errors.length) throw Error(errors.join(' / '))
    const boxes = await scan()
    for (const [i, b] of boxes.entries()) {
      b.local = local[i].id
      b.localReason = local[i].reason
    }
    papers.push({ file: basename(file), sha256: digest(bytes), pages, boxes })
    if (reader !== digest(readFileSync(html))) throw Error('Reader changed during scan')
    writeFileSync(
      out,
      JSON.stringify({ reader, chromium: browser.version(), coordinates, papers }, null, 2) + '\n'
    )
    if (process.env.PROFILE)
      console.log(
        basename(file),
        boxes.length,
        boxes.filter((b) => b.local).length,
        boxes.filter((b) => b.id).length,
        boxes.filter((b) => b.projections.length).length,
        Math.round((Date.now() - since) / 1000)
      )
    await page.locator('#paper .close').click()
  }
} finally {
  await browser.close()
}
