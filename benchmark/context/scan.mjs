import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { digest } from '../data.js'
const [html, dir, dest] = process.argv.slice(2)
const refs = JSON.parse(readFileSync(process.argv[5] || 'benchmark/context/refs.json'))
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  const result = { html: digest(readFileSync(html)), browser: browser.version(), papers: [] }
  const errors = []
  let optIn = false
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (
      /^https?:/.test(r.url()) &&
      (!optIn ||
        r.method() !== 'GET' ||
        !/^https:\/\/(?:rest\.uniprot\.org\/uniprotkb\/search\?|alphafold\.ebi\.ac\.uk\/api\/prediction\/)/.test(
          r.url()
        ))
    )
      errors.push('Unexpected network request')
  })
  page.setDefaultTimeout(120000)
  await page.goto(pathToFileURL(html).href)
  await page.locator('#labels text').first().waitFor()
  for (const { key, sha256, pages } of refs) {
    const buffer = readFileSync(join(dir, key + '.pdf'))
    assert.equal(digest(buffer), sha256)
    await page
      .locator('#paperFile')
      .setInputFiles({ name: 'article.pdf', mimeType: 'application/pdf', buffer })
    await page.locator('#paperMark:enabled').waitFor()
    assert.equal(await page.locator('.paper-page').count(), pages)
    assert.doesNotMatch(await page.locator('#paperStatus').textContent(), /未识别|pages? skipped/)
    const button = page.locator('#paperGene')
    const query = await button.isVisible()
    if (query && process.env.FIGORBIT_GENE === '1') {
      optIn = true
      await button.click()
      await page.locator('#paperGene[data-state=done]').waitFor()
      optIn = false
    }
    const boxes = await page.locator('.paper-hotspot').evaluateAll((bs) =>
      bs.map((b) => ({
        page: +b.closest('[data-page]').dataset.page,
        rect: ['left', 'top', 'width', 'height'].map((k) => +(parseFloat(b.style[k]) / 100).toFixed(5)),
        id: b.dataset.af || b.dataset.pdb || '',
        ...(b.dataset.source?.startsWith('本机 AI') ? { context: true } : {}),
        ...(b.dataset.afChoices ? { candidates: b.dataset.afChoices.split(',') } : {})
      }))
    )
    assert.deepEqual(errors, [])
    result.papers.push({ key, boxes, ...(query ? { query: true } : {}) })
    console.log(key, boxes.length, boxes.filter((b) => b.id).length)
    writeFileSync(dest, JSON.stringify(result, null, 2) + '\n')
    await page.locator('#paper .close').click()
    await page.locator('#paperPages').locator('.paper-page').first().waitFor({ state: 'detached' })
  }
} finally {
  await browser.close()
}
