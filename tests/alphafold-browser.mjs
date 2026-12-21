// Optional live verification with the original OA PDFs. No files are uploaded.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { digest } from '../benchmark/data.js'
const dir = process.env.FIGORBIT_AF_DIR
if (!dir) throw Error('Set FIGORBIT_AF_DIR to a directory containing the named study PDFs')
const url = process.env.FIGORBIT_READER_URL || new URL('../dist/FigOrbit.html', import.meta.url).href
const refs = ['refs', 'fresh', 'final'].flatMap((name) =>
  JSON.parse(readFileSync('benchmark/alphafold/' + name + '.json'))
)
if (process.env.FIGORBIT_CONTEXT === '1')
  refs.push(...JSON.parse(readFileSync('benchmark/context/refs.json')))
if (process.env.FIGORBIT_CONTEXT === '1')
  refs.push(...JSON.parse(readFileSync('benchmark/context/confirm.json')))
const records = process.argv[2] ? JSON.parse(readFileSync(process.argv[2])).papers : [{ key: 'A6' }]
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const outcomes = []
try {
  const p = await browser.newPage({ viewport: { width: 1310, height: 890 } })
  const errors = [],
    requests = []
  p.setDefaultTimeout(90000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url()) && r.url() !== url) requests.push([r.method(), r.url()])
  })
  const $ = (s) => p.locator(s)
  await p.goto(url)
  await $('#labels text').first().waitFor()
  for (const { key, boxes, query } of records) {
    if (boxes && !boxes.some((b) => b.id.startsWith('AF-'))) continue
    const buffer = readFileSync(join(dir, key + '.pdf'))
    assert.equal(digest(buffer), refs.find((r) => r.key === key).sha256)
    const n = requests.length
    await $('#paperFile').setInputFiles({ name: 'article.pdf', mimeType: 'application/pdf', buffer })
    await $('#paperMark:enabled').waitFor()
    assert.equal(requests.length, n)
    if (query && process.env.FIGORBIT_GENE === '1') {
      await $('#paperGene').click()
      await $('#paperGene[data-state=done]').waitFor()
    }
    const markers = $('.paper-hotspot')
    const ids = await markers.evaluateAll((bs) => bs.map((b) => b.dataset.af))
    if (boxes)
      assert.deepEqual(
        ids,
        boxes.map((b) => (b.id.startsWith('AF-') ? b.id : ''))
      )
    else assert.deepEqual(ids.filter(Boolean), ['AF-M9PNN2-F1', 'AF-M9PNM7-F1'])
    for (const [i, id] of ids.entries()) {
      if (!id) continue
      assert.equal(await markers.nth(i).getAttribute('data-pdb'), '')
      await markers.nth(i).evaluate((b) => b.click())
      await $('#paperDock[data-state=ready],#paperDock[data-state=error]').waitFor()
      const ready = (await $('#paperDock').getAttribute('data-state')) === 'ready'
      assert.equal(await $('#paperOrigin').textContent(), 'Predicted')
      if (ready) {
        await $('#paperEdit').click()
        assert.match(await $('#paperPrediction').textContent(), /monomer prediction/)
        assert.equal(
          await $('#paperEntry').getAttribute('href'),
          'https://alphafold.ebi.ac.uk/entry/' + id
        )
        if (boxes?.[i]?.context) {
          assert.ok(await $('#paperContext').isVisible())
          assert.ok((await $('#paperBody').textContent()).length > 12)
          assert.match(await $('#paperSnippet').textContent(), /caption/)
        }
        if ((key === 'A6' && !boxes) || boxes?.[i]?.context) {
          await p.setViewportSize({ width: 380, height: 810 })
          assert.ok(await $('#paperEvidence').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
          await p.setViewportSize({ width: 1310, height: 890 })
        }
      }
      outcomes.push({ key, i, id, ready })
      console.log(key, i, id, ready)
      await $('#paperReturn').click()
    }
    await $('#paper .close').click()
    await $('.paper-page').first().waitFor({ state: 'detached' })
  }
  for (const [method, path] of requests) {
    assert.equal(method, 'GET')
    if (
      process.env.FIGORBIT_GENE === '1' &&
      path.startsWith('https://rest.uniprot.org/uniprotkb/search?')
    )
      continue
    assert.match(
      path,
      /^https:\/\/alphafold\.ebi\.ac\.uk\/(?:api\/prediction\/[A-Z0-9]+|files\/AF-[A-Z0-9]+-F1-model_v\d+\.cif)$/
    )
  }
  assert.deepEqual(errors, [])
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(outcomes, null, 2) + '\n')
  else assert.ok(outcomes.length && outcomes.every((x) => x.ready))
} finally {
  await browser.close()
}
