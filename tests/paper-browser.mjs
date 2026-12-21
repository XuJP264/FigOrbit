import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1370, height: 860 } })
page.setDefaultTimeout(20000)
const errors = [],
  requests = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) requests.push(r.url())
})
const $ = (s) => page.locator(s)
const click = (s) => $(s).click()
const ready = () => $('#paperDock[data-state="ready"]').waitFor()
const waitScan = async () => {
  await $('#paper[open]').waitFor()
  await $('#paperProgress').waitFor({ state: 'hidden' })
  await $('#paperMark:enabled').waitFor()
}
async function drag(el, dx = 65, dy = 28) {
  const box = await el.boundingBox()
  const x = box.x + box.width * 0.4,
    y = box.y + box.height * 0.4
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 12 })
  await page.mouse.up()
}
async function render() {
  await ready()
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  )
  const image = await $('#paperViewport').screenshot()
  const { data } = PNG.sync.read(image)
  let colored = 0
  for (let n = 0; n < data.length; n += 4)
    if (Math.max(data[n], data[n + 1], data[n + 2]) - Math.min(data[n], data[n + 1], data[n + 2]) > 50)
      colored++
  assert(colored > 500, 'inline model should contain colored pixels')
  return image
}
async function drop(file) {
  const buffer = readFileSync(file)
  const dataTransfer = await page.evaluateHandle((b64) => {
    const dt = new DataTransfer()
    dt.items.add(
      new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'paper.pdf', {
        type: 'application/pdf'
      })
    )
    return dt
  }, buffer.toString('base64'))
  await page.dispatchEvent('body', 'dragover', { dataTransfer })
  await page.dispatchEvent('body', 'drop', { dataTransfer })
  await dataTransfer.dispose()
  await page.waitForFunction(() => document.querySelector('#paperTitle').textContent === 'paper.pdf')
  await waitScan()
}
const hotspots = (n) => $('[data-page="' + n + '"] .paper-hotspot')
const ids = (n) => hotspots(n).evaluateAll((bs) => bs.map((b) => b.dataset.pdb))
const url = process.env.FIGORBIT_READER_URL || new URL('../dist/FigOrbit.html', import.meta.url).href
try {
  await page.goto(url + '#paper', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await waitScan()
  assert.equal(await $('.paper-page').count(), 2)
  assert.deepEqual((await ids(1)).slice(0, 4), Array(4).fill('6IV9'))
  assert.deepEqual(await ids(2), ['6IV9', '6E9F'])
  const text = await $('.paper-text span').first().boundingBox()
  assert(text.width > 20 && text.height > 5, 'PDF text should be selectable')
  await hotspots(1).first().click()
  const start = await render()
  await drag($('#paperViewport'))
  assert(!start.equals(await render()), 'model rotates under pointer drag')
  await click('#paperReset')
  await click('#paperExpand')
  assert((await $('#paperViewport').boundingBox()).width > 400)
  await click('#paperEdit')
  assert.match(await $('#paperReason').textContent(), /6IV9.*Page 2/)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  assert(await $('#paper[open]').isVisible())
  assert(await $('#paperDock').isHidden())
  console.log('PASS PDF indexing, cross-page evidence, inline model, drag and nested escape')
  await click('#paperPlus')
  await click('#paperNext')
  await hotspots(2).last().click()
  await render()
  assert.equal(await $('#paperEdit strong').textContent(), '6E9F')
  await click('#paperReturn')
  await click('#paperFit')
  await $('.paper-row').first().click()
  await $('.paper-row').last().click()
  await ready()
  assert.equal(await $('#paperEdit strong').textContent(), '6E9F')
  await click('#paperReturn')
  await click('#paperPrev')
  await click('#paperMark')
  await drag(hotspots(1).first(), 75, 65)
  await $('#paperRemove').waitFor()
  await click('#paperRemove')
  assert.equal(await hotspots(1).count(), 4)
  await page.setViewportSize({ width: 390, height: 820 })
  await hotspots(1).first().click()
  await render()
  assert(
    await page.evaluate(() => {
      const r = document.querySelector('#paperDock').getBoundingClientRect()
      return r.left >= 0 && r.right <= innerWidth
    })
  )
  console.log('PASS page zoom, switching models, manual region, resize and narrow screen')
  await click('#paper .close')
  await page.setViewportSize({ width: 1370, height: 860 })
  await $('#paperFile').setInputFiles({
    name: 'broken.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('broken')
  })
  await $('#paperProgress').waitFor({ state: 'hidden' })
  assert(await $('#paperEmpty').isVisible())
  assert.equal(await $('.paper-hotspot').count(), 0)
  await click('#paper .close')
  await click('#open')
  await click('#samplePaper')
  await waitScan()
  assert.equal(await $('.paper-row').count(), 6)
  if (process.env.FIGORBIT_PDF) {
    await drop(process.env.FIGORBIT_PDF)
    assert.deepEqual((await ids(3)).slice(0, 4), Array(4).fill('6IV9'))
    // The two additional RNA-only drawings (i,j) have no unique entry.
    assert.deepEqual((await ids(9)).filter(Boolean), ['5XWY', '6IV9', '6AAY', '5XWP', '6E9F'])
    assert((await $('.paper-raster').count()) < (await $('.paper-page').count()))
    await hotspots(3).first().click()
    await render()
    await click('#paperEdit')
    assert.match(await $('#paperReason').textContent(), /Fig\. 7b.*Page 9/)
    await click('#paperReturn')
    await click('[data-filter=uncertain]')
    await $('.paper-row[data-action=info]:visible').first().click()
    await $('#paperNotice').waitFor()
    assert(
      await $('#paperEvidence').isHidden(),
      'Unmatched figures should explain the issue without prompting for IDs'
    )
    await click('#paperInspect')
    await $('#paperEvidence').waitFor()
    assert.equal(await $('#paperId').inputValue(), '')
    await $('#paperId').fill('INVALID')
    await click('.paper-submit button')
    assert(await $('#paperError').isVisible())
    await $('#paperId').fill('6iv9')
    await click('.paper-submit button')
    await render()
    console.log(
      'PASS real 11-page PDF drag/drop, five independent panel IDs, uncertain ID and manual correction'
    )
  }
  await click('#paper .close')
  await $('#labels text').first().waitFor()
  assert.deepEqual(errors, [])
  assert.deepEqual(
    requests.filter((u) => !u.startsWith(url.split('#')[0])),
    []
  )
  console.log('PASS malformed PDF, new import, cleanup and no document requests')
} finally {
  await browser.close()
}
