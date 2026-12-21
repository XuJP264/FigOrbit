// Record the shipped reader's decisions. No annotation data, coordinate downloads,
// or filename-derived evidence is passed to the inference code.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { digest } from '../data.js'

const [html, out, ...files] = process.argv.slice(2)
if (!files.length) throw Error('Usage: node benchmark/reader/scan.mjs reader.html out.json *.pdf')
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const papers = []
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1420, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  page.setDefaultTimeout(120000)
  await page.goto(pathToFileURL(resolve(html)).href)
  await page.locator('#labels text').first().waitFor()
  for (const path of files) {
    const bytes = readFileSync(path)
    await page
      .locator('#paperFile')
      .setInputFiles({ name: 'article.pdf', mimeType: 'application/pdf', buffer: bytes })
    await page.locator('#paper[open]').waitFor()
    await page.locator('#paperProgress').waitFor({ state: 'hidden' })
    const { pages, boxes, failed } = await page.evaluate(() => {
      const pages = document.querySelectorAll('.paper-page').length
      const boxes = Array.from(document.querySelectorAll('.paper-hotspot'), (b) => ({
        page: Number(b.closest('[data-page]').dataset.page),
        rect: ['left', 'top', 'width', 'height'].map((k) =>
          Number((parseFloat(b.style[k]) / 100).toFixed(6))
        ),
        id: b.dataset.pdb,
        reason: b.dataset.reason || '',
        supplemental: b.dataset.supplemental === 'true',
        source: b.title
          .split(' · ')
          .slice(b.title.includes(' · 图 ') ? 3 : 2)
          .join(' · ')
      }))
      return {
        pages,
        boxes,
        failed:
          !!document.querySelector('[data-error]') ||
          /未识别|pages? skipped/.test(document.querySelector('#paperStatus').textContent)
      }
    })
    if (!pages || failed || errors.length) throw Error('Failed: ' + path + ' ' + errors.join(' '))
    const file = basename(path)
    papers.push({ file, sha256: digest(bytes), pages, boxes })
    console.log(file, pages, boxes.length, boxes.filter((b) => b.id).length)
    writeFileSync(
      out,
      JSON.stringify(
        { reader: digest(readFileSync(html)), chromium: browser.version(), papers },
        null,
        2
      ) + '\n'
    )
    await page.locator('#paper .close').click()
  }
} finally {
  await browser.close()
}
