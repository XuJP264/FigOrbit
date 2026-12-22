// Supplementary integration check, not a blind benchmark. One selected hotspot per
// PMC illustration in a minimal HTML page with the original DOI and figure label.
import { readFileSync as read, writeFileSync as write, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import registry from '../../registry/index.json' with { type: 'json' }
const base = 'benchmark/atlas'
const work = '.work/atlas/article'
const rows = JSON.parse(read(base + '/illustrations.json'))
const dir = resolve('dist/extension')
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--enable-unsafe-extension-debugging',
    '--disable-extensions-except=' + dir,
    '--load-extension=' + dir
  ],
  viewport: { width: 1366, height: 930 }
})
const article = createServer((req, res) => {
  const r = rows.find((item) => req.url === '/' + item.key || req.url === '/' + item.key + '.jpg')
  if (!r) return res.writeHead(404).end()
  if (req.url.endsWith('.jpg'))
    return res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(read(work + '/' + r.key + '.jpg'))
  res
    .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
    .end(
      '<!doctype html><meta name="citation_doi" content="' +
        r.doi +
        '"><figure><img style="max-height:760px;max-width:930px" src="/' +
        r.key +
        '.jpg"><figcaption>' +
        r.label +
        '</figcaption></figure>'
    )
})
const results = []
try {
  await new Promise((r) => article.listen(0, '127.0.0.1', r))
  const page = ctx.pages()[0]
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
  const id = new URL(worker.url()).hostname
  const cdp = await ctx.browser().newBrowserCDPSession()
  for (const r of rows) {
    const test = { key: r.key, doi: r.doi, fig: r.fig }
    results.push(test)
    const file = work + '/' + r.key + '.jpg'
    if (!existsSync(file) || createHash('sha256').update(read(file)).digest('hex') !== r.sha256)
      throw Error('Missing or changed ' + file)
    const paper = registry.papers.find((d) => d.doi === r.doi.toLowerCase())
    const first = paper?.views.find((v) => v.ids.length === 1 && v.figure.match(/^\d+/)?.[0] === r.fig)
    if (!first?.web) {
      test.status = 'no signature'
      continue
    }
    test.expected = first.ids[0]
    let reader
    try {
      await page.goto('http://127.0.0.1:' + article.address().port + '/' + r.key)
      await page.bringToFront()
      const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] })
      const tab = targetInfos.find((t) => t.url === page.url())
      await cdp.send('Extensions.triggerAction', { id, targetId: tab.targetId })
      await page.getByRole('button', { name: '框选区域' }).waitFor({ timeout: 5000 })
      const img = page.locator('img')
      const b = await img.boundingBox()
      const [, , x, y, w, h] = first.web
      const position = { x: b.width * (x + w / 2), y: b.height * (y + h / 2) }
      await img.hover({ position })
      ;[reader] = await Promise.all([
        ctx.waitForEvent('page', { timeout: 7000 }),
        img.click({ position, timeout: 5000 })
      ])
      const frame = reader.frameLocator('iframe')
      const dock = frame.locator('#paperDock')
      await frame
        .locator('#paper[open], #importer[open] #editor:not([hidden])')
        .first()
        .waitFor({ timeout: 12000 })
      await reader.waitForTimeout(420)
      test.boxes = await frame.locator('.paper-hotspot[data-doi]').count()
      if (!test.boxes) test.status = 'fallback'
      else {
        await frame
          .locator('#paperDock:is([data-state=ready],[data-state=error])')
          .waitFor({ timeout: 45000 })
        test.status = await dock.getAttribute('data-state')
        if (test.status === 'ready') {
          test.actual = await frame.locator('#paperEdit strong').textContent()
          test.status = test.actual === test.expected ? 'matched' : 'wrong'
        }
      }
    } catch (e) {
      console.log(e.message.slice(0, 180))
      test.status = e.name
    } finally {
      if (reader) await reader.close()
      console.log(test.key, test.status, test.actual || '')
      write(work + '/results.json', JSON.stringify(results, null, 2) + '\n')
    }
  }
} finally {
  article.close()
  await ctx.close()
}
