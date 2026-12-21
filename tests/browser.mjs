import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { MVSData } from 'molstar/lib/commonjs/extensions/mvs/mvs-data.js'

// Exercise the same standalone file that a reader opens, without a server.
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1366, height: 870 } })
const errors = [],
  requests = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) requests.push(r.url())
})
page.setDefaultTimeout(12000)
const $ = (selector) => page.locator(selector)
const waitForText = (selector, text) =>
  page.waitForFunction(([s, t]) => document.querySelector(s).textContent === t, [selector, text])
async function exported(selector) {
  await $('#export').click()
  const [download] = await Promise.all([page.waitForEvent('download'), $(selector).click()])
  return readFileSync(await download.path())
}
async function sourceBox(x, y) {
  const box = await $('#preview').boundingBox()
  await page.mouse.click(box.x + box.width * x, box.y + box.height * y)
}
async function openFile(file) {
  await $('#open').click()
  if (/\.pdf$/i.test(file)) await $('#manualPdf').check()
  await $('#file').setInputFiles(file)
  await $('#editor').waitFor()
}
try {
  await page.goto(new URL('../dist/FigOrbit.html', import.meta.url).href)
  await $('#labels text').first().waitFor()
  assert.equal(await $('#labels text').count(), 6)
  const markers = () =>
    $('#labels circle').evaluateAll((nodes) =>
      nodes.map((n) => [n.cx.baseVal.value, n.cy.baseVal.value])
    )
  const before = await markers()
  const box = await $('#viewport').boundingBox()
  await page.mouse.move(box.x + 250, box.y + 160)
  await page.mouse.down()
  await page.mouse.move(box.x + 355, box.y + 185, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(250)
  assert.notDeepEqual(await markers(), before)
  await $('#original').click()
  await page.waitForTimeout(250)
  assert.deepEqual(await markers(), before)
  await $('#play').click()
  await page.waitForTimeout(400)
  await $('#play').click()
  assert.notDeepEqual(await markers(), before)
  await $('#home').click()
  await $('#label').click()
  assert.equal(await $('#labels text').count(), 0)
  await $('#label').click()
  await $('#legend button').first().click()
  await $('#focusInfo').waitFor()
  assert.match(await $('#focusInfo').textContent(), /NTD/)
  await $('#clear').click()
  await $('#full').click()
  await page.keyboard.press('Escape')
  assert(!(await $('#scene').evaluate((e) => e.classList.contains('full'))))
  console.log('PASS drag, reset, spin, labels, highlight and expand')
  await $('#expand').click()
  await $('.original-figure button').nth(2).click()
  await $('[data-style="surface"][aria-pressed="true"]').waitFor()
  await $('#loading').waitFor({ state: 'hidden' })
  await $('[data-style="cartoon"]').click()
  for (const selector of ['#plus', '#minus']) await $(selector).click()
  await $('#home').click()
  await page.waitForTimeout(250)
  const scene = JSON.parse(await exported('#mvs'))
  assert.equal(MVSData.validationIssues(scene, { noExtra: true }), undefined)
  const exportedImage = PNG.sync.read(await exported('#png'))
  assert(exportedImage.width > 1000)
  let colorful = 0
  for (let i = 0; i < exportedImage.data.length; i += 4)
    if (Math.abs(exportedImage.data[i] - exportedImage.data[i + 2]) > 60) colorful++
  assert(colorful > 40000)
  console.log('PASS original figure hotspots, styles, zoom, MVS validation and nonempty PNG')
  await $('#switchFigure').selectOption('7')
  await $('#strip.two').waitFor()
  await $('#strip button').last().click()
  await waitForText('#pdbId', '6E9F')
  assert.equal(await $('#legend button').count(), 7)
  await $('#brand').click()
  await waitForText('#pdbId', '6IV9')
  assert.equal(await $('#labels text').count(), 6)
  await openFile('data/fig1.png')
  await sourceBox(0.13, 0.45)
  await $('#caption').fill('PDB code: 6IV9')
  assert.equal(await $('#id').inputValue(), '6IV9')
  await $('#apply').click()
  await $('#importer').waitFor({ state: 'hidden' })
  await $('#demo').click()
  await $('#strip').waitFor()
  console.log('PASS both models and a full image with caption')
  if (process.env.FIGORBIT_PDF) {
    await openFile(process.env.FIGORBIT_PDF)
    await $('#page').fill('9')
    await $('#page').press('Enter')
    await page.waitForFunction(
      () =>
        document.querySelectorAll('#proposals button').length >= 5 &&
        !document.querySelector('#page').disabled
    )
    const choices = []
    for (const [x, y, expected] of [
      [0.25, 0.15, '5XWY'],
      [0.74, 0.15, '6AAY'],
      [0.25, 0.33, '5XWP'],
      [0.5, 0.33, '6E9F'],
      [0.5, 0.15, '6IV9']
    ]) {
      await sourceBox(x, y)
      choices.push(await $('#id').inputValue())
      assert.equal(choices.at(-1), expected)
    }
    await $('#apply').click()
    await $('#importer').waitFor({ state: 'hidden' })
    await waitForText('#pdbId', '6IV9')
    console.log('PASS PDF page 9, all five structural panels:', choices.join(', '))
  }
  if (process.env.FIGORBIT_EVIDENCE_PDF) {
    await openFile(process.env.FIGORBIT_EVIDENCE_PDF)
    await page.waitForFunction(() => document.querySelectorAll('.deposited').length >= 4)
    const option = $('#candidates .deposited').filter({ hasText: '7ADO' })
    await option.click()
    assert.equal(await $('#id').inputValue(), '7ADO')
    assert.match(await $('#record strong').textContent(), /PDF Page 41/)
    assert.match(await $('#record span').textContent(), /7ADO/)
    await $('#id').fill('1M71')
    assert(await $('#record').isHidden())
    await $('#file').setInputFiles('data/fig1.png')
    await page.waitForFunction(() => !document.querySelectorAll('#candidates .deposited').length)
    assert(await $('#record').isHidden())
    await page.keyboard.press('Escape')
    console.log('PASS source snippets, page numbers and clearing old PDF evidence')
  }
  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 840 })
    await page.waitForTimeout(100)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log('PASS mobile to desktop, no uncaught errors and no HTTP requests')
} finally {
  await browser.close()
}
