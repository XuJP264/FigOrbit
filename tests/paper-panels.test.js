import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { locatePanels, panelAt } from '../src/detect.js'
import { paperPanels } from '../src/paper-panels.js'

function blank(w = 1300, h = 1800) {
  const ctx = createCanvas(w, h).getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  return ctx
}
const page = (ctx) => ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)

test('independent rasterized Cas13d views have the expected styles and reading order', async () => {
  const ctx = blank()
  const figure = await loadImage('data/fig1.png')
  ctx.drawImage(figure, 150, 200, 1000, 631)
  const boxes = paperPanels(page(ctx))
  const row = [280, 550, 790, 1050].map((x) => panelAt(boxes, x, 500))
  assert.deepEqual(row, boxes.slice(0, 4))
  assert.deepEqual(
    row.map((p) => p.style),
    ['cylinder', 'cylinder', 'surface', 'surface']
  )
  assert.equal(panelAt(boxes, 350, 262), undefined, 'domain schematic')
  for (const {
    rect: [x, y, w, h],
    score
  } of boxes) {
    assert(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1300 && y + h <= 1800)
    assert(score >= 0 && score <= 1)
  }
})

test('TRPC4 density and ribbon rows remain separate, with no hit on the topology diagram', async () => {
  const ctx = blank()
  ctx.drawImage(await loadImage('benchmark/sets/b/6g1k.jpg'), 150, 100, 1000, 1275)
  const boxes = paperPanels(page(ctx))
  for (const x of [390, 720, 1010]) {
    assert.equal(panelAt(boxes, x, 255)?.style, 'surface')
    assert.equal(panelAt(boxes, x, 617)?.style, 'cartoon')
  }
  assert.equal(panelAt(boxes, 340, 1050), undefined)
})

test('a thin colored annotation joining two models is cut at the gutter', async () => {
  const ctx = blank(1000, 1400)
  const img = await loadImage('data/fig1.png')
  for (const x of [170, 520]) ctx.drawImage(img, 0, 358, 529, 477, x, 300, 300, 270)
  ctx.fillStyle = '#7970c4'
  ctx.fillRect(370, 425, 250, 2)
  const image = page(ctx)
  assert.equal(locatePanels(image).length, 1)
  const boxes = paperPanels(image)
  assert.equal(boxes.length, 2)
  assert.equal(panelAt(boxes, 320, 425), boxes[0])
  assert.equal(panelAt(boxes, 670, 425), boxes[1])
  assert(boxes[0].rect[0] + boxes[0].rect[2] <= boxes[1].rect[0])
  const lines = Array.from({ length: 9 }, (_, i) => ({
    x: 170,
    y: 330 + i * 19,
    w: 290,
    h: 14,
    text: 'A paragraph on a page'
  }))
  assert.equal(panelAt(paperPanels(image, lines), 320, 425), undefined)
})

test('empty pages, flat blocks, and overplotted traces do not create 3D buttons', () => {
  const ctx = blank(760, 960)
  assert.deepEqual(paperPanels(page(ctx)), [])
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = i % 2 ? '#D65AB3' : '#4B65C3'
    ctx.fillRect(140 + 45 * i, 145, 45, 230)
  }
  for (let i = 0; i < 24; i++) {
    ctx.strokeStyle = 'hsl(' + i * 14 + ',65%,42%)'
    ctx.lineWidth = 2
    ctx.beginPath()
    for (let x = 0; x < 430; x++) ctx.lineTo(140 + x, 550 + 5 * i + Math.sin(x / 5 + i) * 8)
    ctx.stroke()
  }
  ctx.strokeStyle = '#16161d'
  ctx.lineWidth = 4
  ctx.strokeRect(139, 530, 435, 150)
  assert(locatePanels(page(ctx)).length >= 2)
  assert.deepEqual(paperPanels(page(ctx)), [])
})

test('extra views recover adjacent side views without replacing the primary hit or including the schematic', async () => {
  const ctx = blank()
  ctx.drawImage(await loadImage('benchmark/sets/b/7aqo.jpg'), 50, 100, 1100, (1100 * 2120) / 2109)
  const boxes = paperPanels(page(ctx))
  assert.equal(boxes.length, 6)
  assert.equal(panelAt(boxes, 240, 280), boxes[0])
  assert(!boxes[0].supplemental)
  assert(boxes.slice(1).every((b) => b.supplemental))
  const views = [280, 670].flatMap((y) => [240, 650, 1000].map((x) => panelAt(boxes, x, y)))
  assert(views.every(Boolean))
  assert.equal(new Set(views).size, 6)
  assert.equal(panelAt(boxes, 300, 1010), undefined)
  for (let i = 1; i < boxes.length; i++) {
    const [x, y, w, h] = boxes[i].rect
    for (const {
      rect: [l, t, a, b]
    } of boxes.slice(0, i)) {
      const dx = Math.max(0, Math.min(x + w, l + a) - Math.max(x, l))
      const dy = Math.max(0, Math.min(y + h, t + b) - Math.max(y, t))
      assert(dx * dy <= Math.min(a * b, w * h) * 0.1)
    }
  }
})

test('a small shaded density above a row of models is recovered with the primary order intact', async () => {
  const ctx = blank()
  const figure = await loadImage('benchmark/sets/a/8k8t.png')
  ctx.drawImage(figure, 50, 100, 1000, (1000 * figure.height) / figure.width)
  const boxes = paperPanels(page(ctx))
  assert.equal(panelAt(boxes, 250, 640)?.supplemental, true)
  assert.deepEqual(
    boxes.filter((b) => !b.supplemental),
    [
      [590, 640],
      [910, 640],
      [250, 820],
      [590, 820],
      [910, 820]
    ].map(([x, y]) => panelAt(boxes, x, y))
  )
})
