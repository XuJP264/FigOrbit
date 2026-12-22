import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { PDFDocument } from 'pdf-lib'

const url = process.env.FIGORBIT_READER_URL || new URL('../dist/FigOrbit.html', import.meta.url).href
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.setDefaultTimeout(35000)
const errors = [],
  requests = []
page.on('pageerror', (e) => errors.push(e.message.slice(0, 180)))
page.on('request', (r) => {
  if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) requests.push(r.url())
})
const $ = (s) => page.locator(s)
const ready = () => $('#lab[aria-busy=true]').waitFor({ state: 'hidden' })
const shot = async () => {
  await ready()
  await $('#fPreview').evaluate((e) => e.decode())
}
async function get(selector) {
  const [download] = await Promise.all([page.waitForEvent('download'), $(selector).click()])
  return readFileSync(await download.path())
}
try {
  await page.goto(url + '#paper', { timeout: 90000 })
  await $('.paper-hotspot').first().click()
  await $('#paperDock[data-state=ready]').waitFor()
  assert.equal(await $('#reuseIndex').isChecked(), false)
  const map = JSON.parse(await get('#paperMap'))
  const view = map.panels.find((v) => v.opened.includes('6IV9'))
  assert(view?.ids.includes('6IV9') && view.page > 0)
  assert(view.normalized.every((n, i) => n === view.rect[i] / view.pagePixels[i % 2]))
  await $('#toStudio').click()
  await $('#sRows button').first().waitFor()
  assert.equal(await $('#sRows button').count(), 154)
  await $('#sBack').click()
  await $('#paper[open]').waitFor()
  assert.equal(await $('.paper-page').count(), 2)
  assert.equal(await $('#paperDock').getAttribute('data-displayed'), '6IV9')
  await $('#toStudio').click()
  await ready()
  await $('#sRows button').nth(6).click()
  assert.match(await $('#sInk').textContent(), /Å/)
  const before = await $('#sInk').innerHTML()
  await $('#sCanvas').press('ArrowLeft')
  await page.waitForFunction((s) => document.querySelector('#sInk').innerHTML !== s, before)
  await $('#sHome').click()
  await $('#sCut').fill('3')
  await $('#sCut').press('Tab')
  await ready()
  const n = await $('#sRows button').count()
  assert(n > 0 && n < 154)
  assert.equal((await get('#sCsv')).toString().trim().split('\n').length, n + 1)
  console.log('PASS PDF to contact view, return, anchored labels, cutoff and CSV')
  await $('#sFile').setInputFiles(['data/6iv9.cif', 'data/6e9f.cif'])
  await $('#sPlot:not([hidden])').waitFor()
  assert.equal(await $('#sRows button').count(), 844)
  assert.match(await $('#sScore').textContent(), /6\.75 Å/)
  await $('#sRows button').first().click()
  assert.match(await $('#sInk').textContent(), /6\.03 Å/)
  await $('#sReset').click()
  await $('#sNum').fill('51')
  await $('#sLabel').fill('Sample <A>')
  await $('#sPin').click()
  await $('#sInk text').waitFor()
  await $('#sCapture').click()
  await $('#fPreview').waitFor()
  await shot()
  await $('#fTitle').fill('Title <&> 测试')
  await $('#fAlpha').check()
  await shot()
  const png = PNG.sync.read(await get('#fPNG'))
  assert.equal(png.width, 1063)
  assert.equal(png.data[3], 0)
  assert.match((await get('#fSVG')).toString(), /Title &lt;&amp;&gt; 测试/)
  await $('#fRemove').click()
  await $('#fAlpha').uncheck()
  await $('#sDemo').click()
  await $('#fTabs button').nth(3).waitFor({ timeout: 80000 })
  await shot()
  assert.equal(await $('#fTabs button').count(), 4)
  const file = await get('#fSave')
  const project = JSON.parse(file)
  assert.equal(project.shots.length, 4)
  const close = project.shots[2]
  const line = close.marks.find((m) => m.dashed)
  assert(Math.abs(Math.hypot(line.x - line.u, line.y - line.v) * close.scale - 3.3112) < 0.001)
  const pdf = await PDFDocument.load(await get('#fPDF'))
  assert(Math.abs((pdf.getPage(0).getWidth() * 25.4) / 72 - 180) < 0.01)
  await $('#fLater').click()
  assert.match(await $('#fTitle').inputValue(), /UrCas13d/)
  await $('#fInput').setInputFiles({ name: 'figure.json', mimeType: 'application/json', buffer: file })
  await $('.replaceFigure button[value=replace]').click()
  await ready()
  await shot()
  assert.match(await $('#fTitle').inputValue(), /UrCas13d/)
  console.log(
    'PASS local coordinates, alignment, measured projection, transparent PNG, vector labels, PDF, reorder and restore'
  )
  for (const width of [375, 820, 1100, 1390]) {
    await page.setViewportSize({ width, height: 850 })
    for (const tab of ['studio', 'figure']) {
      await $('#studioTabs [href="#' + tab + '"]').click()
      await ready()
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'width ' + width + ' on ' + tab
      )
    }
  }
  assert.deepEqual(
    requests.filter((u) => !u.endsWith('/favicon.ico')),
    []
  )
  assert.deepEqual(errors, [])
  console.log('PASS responsive layout and no external uploads')
} finally {
  await browser.close()
}
