import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { chromium } from 'playwright'
import { MVSData } from 'molstar/lib/commonjs/extensions/mvs/mvs-data.js'
import { PNG } from 'pngjs'
const result = JSON.parse(read('benchmark/results.json', 'utf8'))
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
const errors = [],
  network = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) network.push(r.url())
})
page.setDefaultTimeout(15000)
const $ = (s) => page.locator(s),
  click = (s) => $(s).click(),
  text = (s) => $(s).textContent()
async function save(s) {
  const [file] = await Promise.all([page.waitForEvent('download'), click(s)])
  return JSON.parse(read(await file.path(), 'utf8'))
}
const ready = () => $('#loading').waitFor({ state: 'hidden' })
async function scene() {
  const s = await save('#export')
  assert.equal(MVSData.validationIssues(s, { noExtra: true }), undefined)
  return s.root.children.find((n) => n.kind === 'camera').params
}
try {
  await page.goto(new URL('../dist/FigOrbit-Benchmark.html', import.meta.url).href)
  await ready()
  assert.deepEqual(await save('#json'), result)
  const initial = await scene()
  const area = await $('#viewport').boundingBox()
  await page.mouse.move(area.x + 130, area.y + 130)
  await page.mouse.down()
  await page.mouse.move(area.x + 200, area.y + 160, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(200)
  assert.notDeepEqual((await scene()).position, initial.position)
  await click('#home')
  await page.waitForTimeout(200)
  const restored = await scene()
  assert(restored.position.every((v, i) => Math.abs(v - initial.position[i]) < 0.01))
  const start = await text('#prediction')
  await $('#poses button').nth(1).click()
  assert.notEqual(await text('#prediction'), start)
  await click('#second')
  await $('#poses button').nth(1).click()
  assert.match(await text('#combination'), /A2 × B2/)
  await click('#reset')
  assert.equal(await text('#prediction'), start)
  await click('#full')
  assert.equal(await $('#regionsMap button').count(), result.papers[0].views.length)
  await $('#regionsMap button').first().click()
  assert.equal(await $('#density').getAttribute('aria-pressed'), 'true')
  await click('#guide')
  assert.equal(await $('#examples a').count(), result.stats.controls)
  const analysis = JSON.parse(read('benchmark/v3-results.json', 'utf8'))
  assert.deepEqual(await save('#dataV3'), analysis)
  await click('#sheet [data-close]')
  await click('#atomic')
  await click('#joint')
  await ready()
  const expected = analysis.replay.groups.find((g) => g.pdb === '6G1K' && !g.density)
  assert.equal(await text('#prediction'), expected.pairs[0].after.predicted.toFixed(1) + '°')
  assert.equal(await text('#pass'), '15 / 18')
  assert.equal(await text('#palette'), '已取色 4/4')
  const colored = await save('#export')
  assert(JSON.stringify(colored).includes(expected.colors[0].color))
  await click('#palette')
  const ordinary = await save('#export')
  assert(!JSON.stringify(ordinary).includes(expected.colors[0].color))
  await click('#palette')
  await click('#second')
  await click('#next')
  assert.equal(await text('#prediction'), expected.pairs[1].after.predicted.toFixed(1) + '°')
  await $('#filter').selectOption('miss')
  assert.equal(await $('.item').count(), 3)
  await click('#independent')
  await $('#filter').selectOption('miss')
  assert.equal(await $('.item').count(), result.stats.model.total - result.stats.model.within)
  await $('#filter').selectOption('all')
  await click('#next')
  await click('#prev')
  await ready()
  console.log(
    'PASS data export, 3D drag, restored camera, MVSJ validation, alternative poses, original figure map and filters'
  )
  const seen = new Set()
  for (const density of [false, true]) {
    await click(density ? '#density' : '#atomic')
    const rows = result.papers.flatMap((p) =>
      p.pairs.filter((pair) => pair.density === density).map((pair) => ({ p, pair }))
    )
    for (const [i, { p, pair }] of rows.entries()) {
      await $('.item').nth(i).click()
      await ready()
      assert.equal(await text('#pdb'), p.pdb)
      assert.equal(await text('#prediction'), pair.predicted.toFixed(1) + '°')
      if (!seen.has(p.pdb)) {
        const png = PNG.sync.read(await $('#viewport').screenshot())
        let n = 0
        for (let j = 0; j < png.data.length; j += 4)
          if (Math.abs(png.data[j] - png.data[j + 2]) > 40) n++
        assert(n > 1000, p.pdb + ' failed to render')
        seen.add(p.pdb)
      }
      for (const [key, target] of [
        ['#first', pair.a],
        ['#second', pair.b]
      ]) {
        if (key === '#second') await click(key)
        const v = p.views[target]
        await page.waitForFunction(([w, h]) => {
          const c = document.querySelector('#crop')
          return c.width === w && c.height === h
        }, v.rect.slice(2))
        assert.equal(await $('#poses button').count(), v.poses.length)
      }
    }
  }
  assert.equal(seen.size, result.stats.papers)
  console.log(
    'PASS all',
    seen.size,
    'PDB models,',
    result.stats.all.total,
    'pairs and both sides of each pair'
  )
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 840 })
    await page.waitForTimeout(130)
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'horizontal overflow ' + width
    )
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(network, [])
  console.log('PASS desktop/mobile and no HTTP requests')
} finally {
  await browser.close()
}
