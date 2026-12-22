import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const host = 'http://127.0.0.1:' + (process.env.PORT || 4383) + '/'
const pdf = readFileSync(process.env.FIGORBIT_PDF)
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  for (const mode of ['basic', 'off', 'fallback']) {
    const page = await browser.newPage({ viewport: { width: 1410, height: 950 } })
    const calls = [],
      errors = []
    const $ = (s) => page.locator(s)
    page.on('pageerror', (e) => errors.push(e.name))
    page.on('request', (r) => {
      if (r.url().startsWith('http') && r.url() !== host) calls.push(r.url())
    })
    await page.route(host + 'analyze', async (route) => {
      const req = route.request()
      assert.equal(req.method(), 'POST')
      const data = req.postDataJSON()
      assert.ok(data.image.startsWith('data:image/jpeg;base64,'))
      assert.equal(data.ids.length <= 12, true)
      await route.fulfill({ status: 502 })
    })
    await page.goto(mode === 'basic' ? pathToFileURL(resolve('dist/FigOrbit.html')).href : host)
    await $('#labels text').first().waitFor()
    assert.equal(await $('#enableAI').isVisible(), mode !== 'basic')
    if (mode === 'off') await $('#enableAI').uncheck()
    if (mode === 'fallback') {
      assert.ok(!(await $('#aiMode').innerText()).includes('本机'))
      if (process.env.FIGORBIT_SCREENSHOT)
        await page.screenshot({ path: process.env.FIGORBIT_SCREENSHOT })
    }
    await $('#paperFile').setInputFiles({ name: 'paper.pdf', mimeType: 'application/pdf', buffer: pdf })
    await $('#paperMark:enabled').waitFor({ timeout: 90000 })
    const status = await $('#paperStatus').textContent()
    assert.equal((await $('.paper-hotspot').count()) > 0, true)
    assert.equal(calls.length > 0, mode === 'fallback')
    assert.ok(calls.every((url) => url === host + 'analyze'))
    if (mode === 'fallback') assert.match(status, /basic detection/)
    assert.deepEqual(errors, [])
    console.log(mode, status, calls.length)
    await page.close()
  }
} finally {
  await browser.close()
}
