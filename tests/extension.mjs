// No host-permission overrides. Chromium grants activeTab via the real toolbar action.
// Use a temporary profile and two isolated, loopback-only HTTP fixture origins.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'

const dir = resolve('dist/extension')
const manifest = JSON.parse(readFileSync(dir + '/manifest.json', 'utf8'))
assert.deepEqual(manifest.permissions, ['activeTab', 'scripting'])
for (const k of [
  'host_permissions',
  'externally_connectable',
  'content_scripts',
  'web_accessible_resources'
])
  assert(!manifest[k])
assert(
  readFileSync(dir + '/sandbox.html').equals(readFileSync('dist/FigOrbit.html')),
  'Rebuild the extension'
)
const errors = [],
  external = []
const caption = 'Figure 1. Cas13d (PDB ID: 6IV9).'
const png = readFileSync('data/fig1.png')
const article = createServer(serve)
const cdn = createServer(serve)
function url(server) {
  return 'http://127.0.0.1:' + server.address().port
}
function serve(req, res) {
  if (req.url === '/image.png') {
    res.writeHead(200, { 'Content-Type': 'image/png' }).end(png)
  } else {
    const origin = req.url.startsWith('/cross') ? url(cdn) : ''
    res
      .writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; img-src http://127.0.0.1:*; require-trusted-types-for 'script'"
      })
      .end(
        '<!doctype html><title>Article</title>' +
          (req.url === '/new' ? '<meta name="citation_doi" content="10.9999/fixture">' : '') +
          (req.url === '/indexed'
            ? '<meta name="citation_doi" content="https://doi.org/10.1038/S41467-019-10507-3">'
            : '') +
          '<figure><img width="640" height="400" src="' +
          origin +
          '/image.png"><figcaption>' +
          (req.url === '/new' ? 'Figure 3. Crystal structure of Cas13d (PDB ID: 6IV9).' : caption) +
          '</figcaption></figure>'
      )
  }
}
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: [
    '--enable-unsafe-swiftshader',
    '--enable-unsafe-extension-debugging',
    '--disable-extensions-except=' + dir,
    '--load-extension=' + dir
  ],
  viewport: { width: 1366, height: 870 },
  deviceScaleFactor: 1
})
ctx.setDefaultTimeout(15000)
ctx.on('weberror', (e) => errors.push(e.error().message))
ctx.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 280))
})
try {
  await Promise.all([article, cdn].map((s) => new Promise((r) => s.listen(0, '127.0.0.1', r))))
  await ctx.route('**/*', (route) => {
    const page = new URL(route.request().url())
    if (page.protocol.startsWith('http') && ![url(article), url(cdn)].includes(page.origin)) {
      external.push(page.origin)
      return route.abort()
    }
    return route.continue()
  })
  const page = ctx.pages()[0]
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
  const id = new URL(worker.url()).hostname
  const browser = await ctx.browser().newBrowserCDPSession()
  const crop = page.getByRole('button', { name: '框选区域' })
  const view = page.getByRole('button', { name: '在 3D 中查看' })
  const img = page.locator('img')
  async function activate() {
    await page.bringToFront()
    const { targetInfos } = await browser.send('Target.getTargets', { filter: [{ type: 'tab' }] })
    const tab = targetInfos.find((t) => t.url === page.url())
    assert(tab)
    await browser.send('Extensions.triggerAction', { id, targetId: tab.targetId })
    await crop.waitFor()
  }
  async function imported(click) {
    const [reader] = await Promise.all([ctx.waitForEvent('page'), click()])
    const frame = reader.frameLocator('iframe')
    const $ = (selector) => frame.locator(selector)
    await $('#editor').waitFor()
    await $('#candidates button').first().waitFor()
    assert.equal(reader.url(), 'chrome-extension://' + id + '/reader.html')
    assert.equal(await $('#caption').inputValue(), caption)
    assert.equal(await $('#id').inputValue(), '6IV9')
    const size = await $('#preview').evaluate((c) => [c.width, c.height])
    return { reader, $, size }
  }
  await page.goto(url(article) + '/figure?private=1#frag')
  assert.equal(await crop.count(), 0)
  await activate()
  await page.keyboard.press('Escape')
  await crop.waitFor({ state: 'detached' })
  await activate()
  await img.hover()
  // A synthetic page click must not send an image or start a capture.
  await view.evaluate((e) => e.click())
  assert.equal(ctx.pages().length, 1)
  const { reader, $, size } = await imported(() => view.click())
  assert.deepEqual(size, [2023, 1276])
  const box = await $('#preview').boundingBox()
  await reader.mouse.click(box.x + box.width * 0.13, box.y + box.height * 0.45)
  await $('#apply').click()
  await $('#importer').waitFor({ state: 'hidden' })
  await $('#demo').waitFor()
  assert.equal(await $('#pdbId').textContent(), '6IV9')
  await $('#loading').waitFor({ state: 'hidden' })
  console.log('PASS toolbar activation, cancellation, original image, caption and 3D match')
  async function download(selector) {
    await $('#export').click()
    const [saved] = await Promise.all([reader.waitForEvent('download'), $(selector).click()])
    return readFileSync(await saved.path())
  }
  assert.equal(JSON.parse(await download('#analysis')).pdb, '6IV9')
  assert.equal(JSON.parse(await download('#mvs')).root.kind, 'root')
  assert(PNG.sync.read(await download('#png')).width > 500)
  console.log('PASS sandbox downloads of analysis, MolViewSpec and PNG')
  await $('#library').click()
  await $('#saveProject:disabled').waitFor()
  const [project] = await Promise.all([reader.waitForEvent('download'), $('#projectFile').click()])
  assert.match(project.suggestedFilename(), /\.figorbit$/)
  const bytes = readFileSync(await project.path())
  assert.equal(JSON.parse(bytes).id, '6IV9')
  assert(!bytes.includes(caption))
  await $('#readProject').setInputFiles({
    name: project.suggestedFilename(),
    mimeType: 'application/json',
    buffer: bytes
  })
  await $('#sheet').waitFor({ state: 'hidden' })
  assert.equal(await $('#pdbId').textContent(), '6IV9')
  console.log('PASS sandbox project download and restore with local storage disabled')
  await $('#studioTabs a[href="#studio"]').click()
  await $('#sRows button').first().click()
  assert.match(await $('#sScore').textContent(), /154/)
  await $('#sCapture').click()
  await $('#fPreview').waitFor()
  const [plate] = await Promise.all([reader.waitForEvent('download'), $('#fPDF').click()])
  assert.equal(
    readFileSync(await plate.path())
      .subarray(0, 4)
      .toString(),
    '%PDF'
  )
  await $('#studioTabs a[href="#reader"]').click()
  await $('#open').waitFor()
  console.log('PASS extension structure inspection, figure PDF and reader return')
  if (process.env.FIGORBIT_PDF) {
    await $('#open').click()
    await $('#manualPdf').check()
    await $('#file').setInputFiles(process.env.FIGORBIT_PDF)
    await $('#page:enabled').waitFor()
    assert.equal(await $('#page').inputValue(), '1')
    console.log('PASS optional PDF import in the sandbox')
  }
  await reader.reload()
  await reader.getByText(/图像已过期/).waitFor()
  await reader.close()
  // Even a known image gets no saved or bundled panel with the default settings.
  await page.goto(url(article) + '/indexed')
  await activate()
  assert.equal(await page.getByRole('checkbox', { name: /使用图号索引/ }).isChecked(), false)
  assert.equal(await page.getByRole('checkbox', { name: /RCSB/ }).isChecked(), false)
  await img.hover()
  const [fresh] = await Promise.all([
    ctx.waitForEvent('page'),
    img.click({ position: { x: 80, y: 184 } })
  ])
  const unindexed = fresh.frameLocator('iframe')
  await unindexed.locator('#paperDock[data-state=ready]').waitFor()
  assert.equal(await unindexed.locator('#paperDock').getAttribute('data-displayed'), '6IV9')
  assert.equal(await unindexed.locator('.paper-hotspot[data-doi]').count(), 0)
  assert.equal(await unindexed.locator('#paperDock').getAttribute('data-saved'), 'false')
  await fresh.close()
  console.log('PASS default image selection uses caption without DOI search or stored panels')
  await page.goto(url(article) + '/indexed')
  await activate()
  await page.getByRole('checkbox', { name: /使用图号索引/ }).check()
  await img.hover()
  const [mapped] = await Promise.all([
    ctx.waitForEvent('page'),
    img.click({ position: { x: 80, y: 184 } })
  ])
  const registered = mapped.frameLocator('iframe')
  await registered.locator('#paperDock[data-state="ready"]').waitFor()
  assert.equal(await registered.locator('#paperEdit strong').textContent(), '6IV9')
  assert.equal(await registered.locator('.paper-hotspot[data-doi]').count(), 4)
  assert.equal(await registered.locator('#importer').isVisible(), false)
  await mapped.close()
  console.log('PASS direct image click, DOI + fingerprint, four indexed views and 3D opening')
  let searches = 0
  await ctx.route('https://search.rcsb.org/**', (route) => {
    const params = JSON.parse(new URL(route.request().url()).searchParams.get('json'))
    assert.equal(params.query.parameters.value, '10.9999/fixture')
    searches++
    return route.fulfill({
      json: { total_count: 1, result_set: [{ identifier: '6IV9' }] },
      headers: { 'access-control-allow-origin': '*' }
    })
  })
  for (const repeat of [false, true]) {
    await page.goto(url(article) + '/new')
    await activate()
    await page.getByRole('checkbox', { name: /RCSB/ }).check()
    await page.getByRole('checkbox', { name: /使用图号索引/ }).check()
    await img.hover()
    const [next] = await Promise.all([
      ctx.waitForEvent('page'),
      img.click({ position: { x: 80, y: 184 } })
    ])
    const view = next.frameLocator('iframe')
    const dock = view.locator('#paperDock[data-state=ready]')
    await dock.waitFor({ timeout: 30000 })
    assert.equal(await dock.getAttribute('data-displayed'), '6IV9')
    if (repeat) assert.equal(await view.locator('.paper-hotspot[data-local]').count(), 1)
    else assert.equal(await dock.getAttribute('data-saved'), 'true')
    await next.close()
  }
  assert.equal(searches, 1)
  const opts = await ctx.newPage()
  await opts.goto('chrome-extension://' + id + '/options.html')
  assert.equal(await opts.locator('#count').textContent(), '1')
  opts.once('dialog', (e) => e.accept())
  await opts.locator('#clear').click()
  assert.equal(await opts.locator('#count').textContent(), '0')
  await opts.close()
  console.log('PASS opt-in DOI fixture, candidate rendering, local extension reuse and deletion')
  await page.goto(url(article) + '/cross')
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    await chrome.tabs.setZoom(tab.id, 1.25)
  })
  await page.waitForFunction(() => Math.abs(devicePixelRatio - 1.25) < 0.001)
  await activate()
  await img.hover()
  const cross = await imported(() => view.click())
  assert.deepEqual(cross.size, [800, 500])
  await cross.reader.close()
  console.log('PASS one-shot handoff and visible cross-origin image fallback')
  await activate()
  await crop.click()
  const bounds = await img.boundingBox()
  const selected = await imported(async () => {
    await page.mouse.move(bounds.x + 12, bounds.y + 140)
    await page.mouse.down()
    await page.mouse.move(bounds.x + 172, bounds.y + 264, { steps: 8 })
    await page.mouse.up()
  })
  assert.deepEqual(selected.size, [200, 155])
  const colors = await selected.$('#preview').evaluate((c) => {
    const bytes = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < bytes.length; i += 4) if (Math.abs(bytes[i] - bytes[i + 2]) > 60) n++
    return n
  })
  assert(colors > 150)
  assert.deepEqual(external, [])
  assert.deepEqual(errors, [])
  console.log('PASS scaled region selection, nonempty crop, no external HTTP or page errors')
} finally {
  if (errors.length) console.error(errors)
  await ctx.close()
  article.close()
  cdn.close()
}
