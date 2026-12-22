import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import { readFileSync as read, writeFileSync as write, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { digest } from '../data.js'
import { pairPanels } from '../metrics.js'

const base = 'benchmark/orbit'
const work = '.work/orbit'
const arm = process.env.ARM || 'after'
assert.ok(['before', 'after'].includes(arm))
const html = join(work, arm + '.html')
const out = join(work, arm)
mkdirSync(out, { recursive: true })
for (const line of read(join(base, 'lock.sha256'), 'utf8').trim().split('\n')) {
  const [sha, name] = line.split(/\s+/)
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(name)) hash.update(bytes)
  assert.equal(hash.digest('hex'), sha, name)
}
const all = JSON.parse(read(join(base, 'targets.json')))
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const clean = (v) => Math.round(v * 10000) / 10000
const save = (r) => write(join(out, r.key + '.json'), JSON.stringify(r, null, 2) + '\n')
async function scan(ref) {
  const { key } = ref
  const buffer = read(join(work, 'pdfs', key + '.pdf'))
  assert.equal(digest(buffer), ref.sha256)
  const page = await browser.newPage({ viewport: { width: 1410, height: 950 }, locale: 'en-US' })
  const $ = (s) => page.locator(s)
  const r = { key, version: browser.version(), requests: [], errors: [], boxes: [], views: [] }
  let current = -1
  page.on('pageerror', (e) => r.errors.push(e.name))
  page.on('request', (req) => {
    if (/^http/.test(req.url()))
      r.requests.push({ target: current, method: req.method(), url: req.url().split('?')[0] })
  })
  page.setDefaultTimeout(120000)
  async function click(n, i, trial) {
    current = trial.i
    const button = $('[data-page="' + n + '"] .paper-hotspot').nth(i)
    const start = Date.now()
    try {
      await button.click({ timeout: 10000 })
      const dock = $('#paperDock:is([data-state=ready],[data-state=review],[data-state=error])')
      await dock.waitFor({ timeout: 60000 })
      trial.state = await dock.getAttribute('data-state')
      trial.ms = Date.now() - start
      if (trial.state === 'ready') {
        await $('#paperViewport canvas').first().waitFor({ timeout: 4000 })
        trial.id = await $('#paperEdit strong').textContent()
        trial.layers = ((await dock.getAttribute('data-overlays')) || '').split(',').filter(Boolean)
        trial.fit = clean(Number(await dock.getAttribute('data-fit')))
        trial.saved = (await dock.getAttribute('data-saved')) === 'true'
        trial.compared = Number(await dock.getAttribute('data-compared'))
        trial.origin = await dock.getAttribute('data-origin')
        trial.preview = await $('#paperSuggestion').isVisible()
        trial.form = await $('#paperEvidence').isVisible()
        const stage = $('#paperViewport')
        await page.waitForTimeout(240)
        const snap = await stage.screenshot({ timeout: 6000 })
        write(join(out, key + '-' + trial.i + '.png'), snap)
        const { data } = PNG.sync.read(snap)
        let ink = 0
        for (let j = 0; j < data.length; j += 4)
          if (Math.min(data[j], data[j + 1], data[j + 2]) < 220 && data[j + 3] > 0) ink++
        trial.ink = ink
        trial.opened = !trial.form && ink > 50
      } else if (trial.state === 'error') trial.error = await $('#paperNotice p').textContent()
    } catch (err) {
      trial.error = err.name
      trial.state = 'failed'
    } finally {
      if (await $('#paperReturn').isVisible()) await $('#paperReturn').click({ timeout: 6000 })
      current = -1
    }
  }
  try {
    await page.goto(pathToFileURL(html).href)
    assert.equal(await page.evaluate(() => localStorage.getItem('figorbit.figure-library.1')), null)
    await $('#labels text').first().waitFor()
    await $('#primarySearch').check()
    const start = Date.now()
    await $('#paperFile').setInputFiles({ name: 'article.pdf', mimeType: 'application/pdf', buffer })
    await $('#paperMark:enabled').waitFor({ timeout: 600000 })
    r.scanMs = Date.now() - start
    r.pages = await $('.paper-page').count()
    r.indexed = Number(await $('#paper').getAttribute('data-indexed'))
    r.doi = await $('#paper').getAttribute('data-doi')
    assert.ok(!r.doi && !r.indexed)
    r.entries = await $('#primaryInfo [data-entry]').evaluateAll((els) =>
      els.map((el) => el.dataset.entry)
    )

    r.scan = await $('#paperStatus').textContent()
    {
      r.boxes = await $('.paper-hotspot').evaluateAll((bs) =>
        bs.map((b) => ({
          page: +b.closest('.paper-page').dataset.page,
          rect: ['left', 'top', 'width', 'height'].map(
            (k) => +(parseFloat(b.style[k]) / 100).toFixed(6)
          ),
          primary: b.dataset.proposal,
          indexed: !!b.dataset.doi,
          action: b.dataset.action,
          id: b.dataset.pdb || b.dataset.af || '',
          source: b.dataset.source || '',
          reason: b.dataset.reason || ''
        }))
      )
      for (const n of new Set(ref.targets.map((t) => t.page))) {
        const targets = ref.targets.map((t, i) => ({ ...t, i })).filter((t) => t.page === n)
        const boxes = r.boxes.filter((b) => b.page === n)
        const edges = pairPanels(targets, boxes)
        for (const [i, t] of targets.entries()) {
          const edge = edges[i]
          const trial = {
            i: t.i,
            action: !t.id && !t.overlay ? 'ambiguous' : edge ? boxes[edge.j].action : 'miss',
            iou: edge ? clean(edge.iou) : 0
          }
          if (edge) trial.box = r.boxes.indexOf(boxes[edge.j])
          if ((t.id || t.overlay) && edge) await click(n, edge.j, trial)
          r.views.push(trial)
        }
      }
    }
    r.saved = await page.evaluate(
      () => JSON.parse(localStorage.getItem('figorbit.figure-library.1') || '[]').length
    )
  } catch (e) {
    r.failure = e.name
    console.error('FAILED', key, e.message.slice(0, 240))
  } finally {
    save(r)
    await page.close()
  }
  console.log(key, r.pages, r.boxes.length, r.views.map((v) => v.state || v.action).join(' '))
}
let q = all.filter((r) => !process.argv[2] || process.argv.slice(2).includes(r.key))
async function worker() {
  while (q.length) await scan(q.shift())
}
try {
  await Promise.all(Array.from({ length: 2 }, worker))
} finally {
  await browser.close()
}
