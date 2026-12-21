import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, offline: true })
page.setDefaultTimeout(30000)
const issues = []
page.on('pageerror', (e) => issues.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) issues.push(r.url())
})
const $ = (s) => page.locator(s),
  click = (s) => $(s).click()
async function file(s) {
  const [f] = await Promise.all([page.waitForEvent('download'), click(s)])
  return readFileSync(await f.path())
}
async function scene() {
  await click('#export')
  return JSON.parse(await file('#mvs')).root
}
async function checkRestore(expected) {
  await $('#sheet').waitFor({ state: 'hidden' })
  assert.equal(await $('#legend button').first().locator('span').last().textContent(), 'Alpha')
  assert.equal(await $('#viewTabs button[aria-pressed=true]').textContent(), 'B')
  const after = await scene()
  for (const attr of ['position', 'target', 'up']) {
    const camera = (s) => s.children[1].params[attr]
    camera(expected).forEach((x, i) => assert(Math.abs(x - camera(after)[i]) < 1e-4, 'camera ' + attr))
  }
  assert.deepEqual(after.children[0], expected.children[0])
}
try {
  await page.goto(new URL('../dist/FigOrbit.html', import.meta.url).href)
  await $('#legend button').first().waitFor()
  await $('#viewTabs button').last().click()
  await click('#edit')
  await $('#part0').fill('Alpha')
  await $('#annotations input[type=color]').first().fill('#113355')
  await click('#applyLabels')
  await click('[data-style=cartoon]')
  await click('#plus')
  await $('#viewport').press('ArrowDown')
  await $('#viewport').press('ArrowLeft')
  const expected = await scene()
  assert(JSON.stringify(expected).includes('Alpha') && JSON.stringify(expected).includes('#113355'))
  await click('#library')
  await $('#projectName').fill('My study')
  await click('#saveProject')
  await $('.resume').waitFor()
  const data = await file('#projectFile')
  assert.equal(JSON.parse(data).name, 'My study')
  await page.reload()
  await $('#legend button').first().waitFor()
  assert.equal(await $('#legend button').first().locator('span').last().textContent(), 'NTD')
  await click('#library')
  await click('.resume')
  await checkRestore(expected)
  console.log('PASS browser library survives reload, restores camera, style, tab, labels and colors')
  await click('#library')
  await click('.remove')
  await click('.remove')
  await $('.resume').waitFor({ state: 'detached' })
  const upload = (buffer) =>
    $('#readProject').setInputFiles({ name: 'test.figorbit', mimeType: 'application/json', buffer })
  const bad = JSON.parse(data)
  bad.id = 'bad-url'
  await upload(Buffer.from(JSON.stringify(bad)))
  await page.waitForFunction(() => document.querySelector('#projectStatus').textContent.includes('Invalid'))
  await upload(data)
  await checkRestore(expected)
  await click('#edit')
  await click('#resetLabels')
  await click('#applyLabels')
  assert(!JSON.stringify(await scene()).includes('#113355'))
  console.log('PASS invalid project rejected, valid project reopens, manual colors reset')
  await click('#open')
  await $('#file').setInputFiles({
    name: 'private-figure.png',
    mimeType: 'image/png',
    buffer: Buffer.from(JSON.parse(data).views[0].image.split(',')[1], 'base64')
  })
  await click('#entire')
  await $('#caption').fill('Unpublished. PDB: 6IV9')
  await click('#apply')
  await $('#another').waitFor()
  await click('#library')
  const user = await file('#projectFile')
  assert(!/private-figure|Unpublished/.test(user.toString()))
  await upload(user)
  await $('#sheet').waitFor({ state: 'hidden' })
  assert(await $('#another').isHidden())
  assert.equal(await $('#pdbId').textContent(), '6IV9')
  for (const w of [390, 320]) {
    await page.setViewportSize({ width: w, height: 850 })
    for (const sel of ['#edit', '#library']) {
      await click(sel)
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            document.querySelector('#sheet').scrollWidth <= document.querySelector('#sheet').clientWidth
        ),
        'overflow ' + w + ' ' + sel
      )
      await page.keyboard.press('Escape')
    }
  }
  assert.deepEqual(issues, [])
  console.log('PASS imported crop saved without filename or caption, offline rematch, mobile layout')
} finally {
  await browser.close()
}
