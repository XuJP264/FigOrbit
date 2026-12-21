import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { MVSData } from 'molstar/lib/commonjs/extensions/mvs/mvs-data.js'
import { angle } from '../src/match.js'

// Exercise the release HTML using a fresh offline Chromium context.
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, offline: true })
page.setDefaultTimeout(20000)
const errors = [],
  requests = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) requests.push(r.url())
})
const $ = (s) => page.locator(s),
  click = (s) => $(s).click()
async function exportData(selector) {
  await click('#export')
  const [file] = await Promise.all([page.waitForEvent('download'), click(selector)])
  return JSON.parse(readFileSync(await file.path(), 'utf8'))
}
async function panel(x, y) {
  await $('#preview').scrollIntoViewIfNeeded()
  const box = await $('#preview').boundingBox()
  await page.mouse.click(box.x + x * box.width, box.y + y * box.height)
  await $('#quality').waitFor()
}
async function ready(id) {
  await page.waitForFunction(
    (id) =>
      document.querySelector('#pdbId').textContent === id &&
      document.querySelector('#loading').hidden &&
      !document.querySelector('#export').disabled,
    id
  )
  assert(await $('#problem').isHidden())
}
const rotation = (view) => view.candidates[view.selected].r
async function audit(pdb, targets, mode = 'estimated') {
  const data = await exportData('#analysis')
  assert.equal(data.schema, 'FigOrbit/0.3')
  assert.equal(data.pdb, pdb)
  assert.equal(data.paletteMode, mode)
  assert.equal(data.views.length, targets.length + 1)
  assert.deepEqual(
    data.angles.map((e) => e.target),
    targets
  )
  data.angles.forEach((e, i) => {
    const value = angle(rotation(data.views[i]), rotation(data.views[i + 1]))
    assert(Math.abs(value - e.value) < 1e-6)
    assert(Math.abs(Math.abs(value - targets[i]) - e.error) < 1e-6)
  })
  for (const group of data.groups) {
    assert.equal(group.shown, mode === 'default' ? group.default : group.estimate.color)
    if (!group.estimate.reliable) assert.equal(group.estimate.color, group.default)
  }
  const swatches = await $('#legend .swatch').evaluateAll((nodes) =>
    nodes.map((el) => getComputedStyle(el).backgroundColor)
  )
  assert.deepEqual(
    swatches,
    data.groups.map(
      ({ shown }) =>
        'rgb(' +
        shown
          .match(/\w\w/g)
          .map((s) => parseInt(s, 16))
          .join(', ') +
        ')'
    )
  )
  return data
}
async function checkScene(data, index = 0) {
  const scene = await exportData('#mvs')
  assert.equal(MVSData.validationIssues(scene, { noExtra: true }), undefined)
  const source = scene.root.children.find((node) => node.kind === 'download')
  assert(source.params.url.endsWith('/' + data.pdb + '.cif'))
  const structure = source.children[0].children[0]
  const colors = structure.children[0].children[0].children.map((c) => c.params.color)
  assert.deepEqual(
    colors,
    data.groups.map((g) => g.shown)
  )
  const camera = scene.root.children.find((node) => node.kind === 'camera').params
  const delta = camera.position.map((v, i) => v - camera.target[i])
  const direction = delta.map((n) => n / Math.hypot(...delta))
  const r = rotation(data.views[index])
  for (let i = 0; i < 3; i++) {
    assert(Math.abs(camera.up[i] - r[i + 3]) < 1e-5, 'MVS camera up')
    assert(Math.abs(direction[i] - r[i + 6]) < 1e-5, 'MVS camera direction')
  }
}
async function palettes(pdb, targets) {
  await ready(pdb)
  const auto = await audit(pdb, targets)
  assert(auto.groups.some((g) => g.estimate.reliable && g.shown !== g.default))
  await checkScene(auto)
  await click('#colors')
  await $('#sheet').waitFor()
  assert.equal(await $('#body table').last().locator('tr').count(), auto.groups.length + 1)
  await page.keyboard.press('Escape')
  await click('#default')
  const baseline = await audit(pdb, targets, 'default')
  assert.deepEqual(
    baseline.groups.map((g) => g.shown),
    auto.groups.map((g) => g.default)
  )
  await checkScene(baseline)
  await click('#estimated')
  assert.deepEqual(await audit(pdb, targets), auto)
  return auto
}
async function checkWidth(width, dialog = false) {
  await page.setViewportSize({ width, height: 840 })
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    'page overflow at ' + width
  )
  if (dialog)
    assert(
      await $('#importer').evaluate((el) => el.scrollWidth <= el.clientWidth),
      'import overflow at ' + width
    )
}
try {
  await page.goto(new URL('../dist/FigOrbit.html', import.meta.url).href)
  await $('#legend button').first().waitFor()
  const cas = await palettes('6IV9', [90])
  assert.equal(cas.groups.length, 6)
  assert(cas.groups.every((g) => g.estimate.reliable))
  console.log('PASS two-view Cas13d automatic and default colors in legend, analysis JSON and MVSJ')
  await $('#switchFigure').selectOption('trpc')
  const joint = await palettes('6G1K', [90, 180])
  assert.equal(joint.groups.length, 4)
  assert.equal(joint.method, '联合推荐')
  assert(joint.angles.every((e) => e.error < 15))
  const tabs = $('#viewTabs button')
  assert.deepEqual(await tabs.allTextContents(), ['A', 'B', 'C'])
  for (const i of [1, 2, 0]) {
    await tabs.nth(i).click()
    assert.equal(await tabs.nth(i).getAttribute('aria-pressed'), 'true')
    assert.equal(await $('#strip button').nth(i).getAttribute('aria-pressed'), 'true')
    await checkScene(joint, i)
  }
  await $('#solution').selectOption('1')
  const independent = await audit('6G1K', [90, 180])
  assert.equal(independent.method, '独立首选')
  assert(independent.views.every((v) => v.selected === 0))
  assert(independent.angles[0].error > 60)
  assert(await $('#alertBadge').isVisible())
  await $('#solution').selectOption('0')
  assert.deepEqual(await audit('6G1K', [90, 180]), joint)
  console.log(
    'PASS TRPC4 A/B/C cameras and palettes, joint versus independent',
    joint.angles.map((e) => e.value.toFixed(1)),
    independent.angles.map((e) => e.value.toFixed(1))
  )
  await click('#open')
  await click('#practice')
  await $('#editor').waitFor()
  assert.equal(await $('#id').inputValue(), '6G1K')
  await panel(0.215, 0.415)
  await click('#pin')
  await $('#angle0').fill('90')
  assert(await $('#id').evaluate((el) => el.readOnly))
  await panel(0.215, 0.415)
  assert.match(await $('#qualityReason').textContent(), /pinned/)
  assert(await $('#overrideRow').isHidden())
  assert((await $('#pin').isDisabled()) && (await $('#apply').isDisabled()))
  await panel(0.57, 0.406)
  await click('#pin')
  await panel(0.86, 0.41)
  assert(await $('#apply').isDisabled())
  await $('#angle1').fill('181')
  assert(await $('#apply').isDisabled())
  await $('#angle1').fill('180')
  assert(await $('#apply').isEnabled())
  await $('#caption').fill('PDB ID: 6E9F')
  assert.match(await $('#qualityReason').textContent(), /6E9F/)
  assert(await $('#apply').isDisabled())
  await $('#override').check()
  assert(await $('#apply').isEnabled())
  await $('#caption').fill('PDB ID: 6G1K')
  assert(!(await $('#override').isChecked()))
  assert(await $('#apply').isEnabled())
  assert(await $('#pin').isHidden())
  assert.equal(await $('#fixedRects span').count(), 2)
  await checkWidth(390, true)
  await checkWidth(1366, true)
  await click('#apply')
  await $('#importer').waitFor({ state: 'hidden' })
  await $('#another').waitFor()
  const imported = await audit('6G1K', [90, 180])
  assert.equal(imported.method, '联合推荐')
  assert(imported.angles.every((e) => e.error < 15))
  assert(imported.views.every((v) => v.quality.level !== 'reject' && !v.quality.overridden))
  assert.doesNotMatch(JSON.stringify(imported), /Vinayagam|data:image|\.jpg/i)
  await checkScene(imported)
  console.log(
    'PASS three user-selected views, duplicate prevention, locked PDB, angle limits, offline joint matching',
    imported.angles.map((e) => e.value.toFixed(1))
  )
  await click('#open')
  await $('#file').setInputFiles('benchmark/sets/a/8k8t.png')
  await $('#editor').waitFor()
  assert.equal(await $('#pinned input').count(), 0)
  await $('#id').fill('8K8T')
  await panel(0.487, 0.18)
  assert.equal(await $('#quality').getAttribute('data-level'), 'reject')
  assert.match(await $('#qualityReason').textContent(), /diagram/)
  assert((await $('#apply').isDisabled()) && (await $('#pin').isDisabled()))
  await $('#override').check()
  assert((await $('#apply').isEnabled()) && (await $('#pin').isEnabled()))
  // Do not submit a non-bundled PDB. A new selection must revoke this override.
  await panel(0.487, 0.18)
  assert(!(await $('#override').isChecked()))
  assert(await $('#apply').isDisabled())
  await $('#override').check()
  await click('#pin')
  assert.equal(await $('#pinned input').count(), 1)
  assert(!(await $('#override').isChecked()))
  await click('#undoPin')
  assert(await $('#pinboard').isHidden())
  assert(await $('#apply').isDisabled())
  assert(!(await $('#id').evaluate((el) => el.readOnly)))
  const blank = new PNG({ width: 128, height: 128 })
  blank.data.fill(255)
  await $('#file').setInputFiles({
    name: 'blank.png',
    mimeType: 'image/png',
    buffer: PNG.sync.write(blank)
  })
  await page.waitForFunction(() => document.querySelector('#preview').width === 128)
  await $('#id').fill('8K8T')
  assert(await $('#overrideRow').isHidden())
  assert(await $('#apply').isDisabled())
  assert.match(await $('#qualityReason').textContent(), /Too few colored pixels/)
  await page.keyboard.press('Escape')
  console.log('PASS schematic blocked, explicit override, selection reset, non-overridable blank')
  for (const width of [360, 390, 768, 1024, 1440]) await checkWidth(width)
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log('PASS responsive layout, zero HTTP requests and no page errors')
} finally {
  await browser.close()
}
