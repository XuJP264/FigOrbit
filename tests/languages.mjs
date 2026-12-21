import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1360, height: 900 } })
const url = new URL(process.env.FIGORBIT_READER_URL || new URL('../dist/FigOrbit.html', import.meta.url))
const demo = process.env.FIGORBIT_READER_URL
  ? new URL('demo/', url)
  : new URL('../docs/demo/index.html', import.meta.url)
const errors = []
const requests = []
page.setDefaultTimeout(45000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (req) => {
  if (
    req.method() !== 'GET' ||
    (req.url().startsWith('http') && new URL(req.url()).origin !== url.origin)
  )
    requests.push(req.url())
})
const $ = (s) => page.locator(s)
const lang = () => $('html').getAttribute('lang')
const title = () => $('#title').textContent()
const loaded = () => $('#legend button').first().waitFor()
const toggle = () => $('.site .language').click()
const scan = () => $('#paperMark:enabled').waitFor()
const checkDemoLink = async (locale) => {
  await $('#shareDemo').click()
  assert.equal(
    await page.evaluate(() => window.copied),
    'https://xujp264.github.io/FigOrbit/?lang=' + locale + '#paper'
  )
}
async function layout() {
  for (const width of [320, 375, 390, 430, 510, 620, 700, 810, 870, 940, 1010, 1280]) {
    await page.setViewportSize({ width, height: 830 })
    const issues = await page.evaluate(() => {
      const failures = []
      for (const selector of [
        '.site nav',
        '.site .language',
        '.model .card-head',
        '#full',
        '.paper .card-head',
        '#reviewBar'
      ]) {
        const el = document.querySelector(selector)
        const r = el.getBoundingClientRect()
        if (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1)
          failures.push(selector)
      }
      return failures
    })
    assert.deepEqual(issues, [], 'Controls fit at ' + width + 'px in ' + (await lang()) + ' ' + issues)
  }
}
try {
  // Capture the clipboard payload without touching the system clipboard.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (t) => {
          window.copied = t
        }
      }
    })
  )
  await page.goto(url.href)
  await loaded()
  assert.equal(await lang(), 'en')
  assert.equal(await title(), 'UrCas13d–crRNA complex')
  assert.match(await page.title(), /Protein structure reader/)
  assert.match(await $('#relation').textContent(), /\d+\.\d°/)
  await checkDemoLink('en')
  await layout()
  await $('#edit').click()
  await $('#part0').fill('结构图')
  await $('#applyLabels').click()
  await toggle()
  assert.equal(await lang(), 'zh-CN')
  assert.match(await title(), /复合物/)
  await checkDemoLink('zh')
  await layout()
  await toggle()
  assert.equal(await $('#legend button').first().locator('span').last().textContent(), '结构图')
  await $('#library').click()
  await $('#projectName').fill('示例图注')
  await $('#saveProject').click()
  await $('.resume').waitFor()
  assert.equal(await $('.resume b').textContent(), '示例图注')
  await $('.remove').click()
  assert.equal(await $('.remove').textContent(), 'Confirm removal')
  await $('.remove').click()
  await $('.resume').waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  await toggle()
  await page.reload()
  await loaded()
  assert.equal(await lang(), 'zh-CN')
  console.log(
    'PASS English first visit, locale persistence, clipboard, user text and layout in both languages'
  )
  const linked = new URL(url)
  linked.searchParams.set('lang', 'en')
  linked.hash = 'paper'
  await page.goto(linked.href)
  await scan()
  assert.equal(await lang(), 'en')
  assert.equal(await $('.paper-hotspot').count(), 6)
  assert.equal(await $('.paper-hotspot').first().textContent(), 'PDB 3D')
  await $('.paper-hotspot').first().click()
  await $('#paperDock[data-state=ready]').waitFor()
  await $('#paperEdit').click()
  assert.equal(await $('#paperOrigin').textContent(), 'Experimental')
  assert.match(await $('#paperReason').textContent(), /Page 2/)
  const text = await $('.paper-text').first().textContent()
  const canvas = await $('#paperViewport canvas').first().elementHandle()
  await $('#paperId').fill('6E9F')
  await $('.paper-top .language').click()
  assert.equal(await lang(), 'zh-CN')
  assert.equal(await $('#paperOrigin').textContent(), '实验')
  assert.match(await $('#paperReason').textContent(), /第 2 页/)
  assert.equal(await $('#paperId').inputValue(), '6E9F')
  assert.equal(await $('.paper-text').first().textContent(), text)
  assert.equal(new URL(page.url()).hash, '#paper')
  if (url.protocol === 'https:') assert.equal(new URL(page.url()).searchParams.get('lang'), 'zh')
  await $('.paper-top .language').click()
  assert.equal(await lang(), 'en')
  assert.equal(await $('#paperDock').getAttribute('data-state'), 'ready')
  assert.equal(await canvas.evaluate((el) => el.isConnected), true)
  assert.equal(await $('#paperId').inputValue(), '6E9F')
  await $('.paper-submit button').click()
  await $('#paperDock[data-state=ready]').waitFor()
  assert.equal(await $('#paperEdit strong').textContent(), '6E9F')
  await $('#paper .close').click()
  await $('#paperFile').setInputFiles({
    name: '结构图.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('broken')
  })
  await $('#paperProgress').waitFor({ state: 'hidden' })
  assert.equal(await $('#paperTitle').textContent(), '结构图.pdf')
  assert.match(await $('#paperEmpty').textContent(), /Cannot read this PDF/)
  console.log(
    'PASS linked sample, switching in place, ID correction, unchanged PDF text, filenames and errors'
  )
  await page.goto(demo.href, { waitUntil: 'domcontentloaded' })
  assert.equal(await lang(), 'en')
  await $('#language').click()
  assert.equal(await lang(), 'zh-CN')
  assert.equal(await $('h1').innerText(), '从论文图 1c 到可旋转的 Cas13d')
  const href = await $('a[href*="#paper"]').first().getAttribute('href')
  assert.equal(href, 'https://xujp264.github.io/FigOrbit/?lang=zh#paper')
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log('PASS walkthrough localization, link and request scope')
} finally {
  await browser.close()
}
