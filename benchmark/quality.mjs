// Pixel-only regression on original crops and a degraded copy. Do not count
// recompressed images as independent samples. This script never reads PDBs or
// uses panel annotations as features.
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { inventory } from './data.js'
import { inspectFigure } from '../src/quality.js'
import { panels } from '../src/case.js'

const groups = ['model', 'density', 'schematic', 'development']
const settings = [
  { name: 'original', maxSide: 1800 },
  { name: 'jpeg', maxSide: 300, quality: 68 }
]
async function measure(image, [x, y, w, h], { maxSide, quality }) {
  const scale = Math.min(1, maxSide / Math.max(w, h))
  const canvas = createCanvas(Math.round(w * scale), Math.round(h * scale))
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, x, y, w, h, 0, 0, width, height)
  if (quality) ctx.drawImage(await loadImage(canvas.toBuffer('image/jpeg', quality)), 0, 0)
  return inspectFigure(ctx.getImageData(0, 0, width, height))
}
const examples = []
async function inspect(image, rect, group, id, view) {
  const results = {}
  for (const setting of settings) results[setting.name] = await measure(image, rect, setting)
  examples.push({ id, view, group, rect, results })
}
for (const p of inventory()) {
  const image = await loadImage(p.image)
  for (const v of p.views) await inspect(image, v.rect, v.density ? 'density' : 'model', p.pdb, v.name)
  if (p.control) await inspect(image, p.control.rect, 'schematic', p.pdb, p.control.figure)
}
for (const key of new Set(panels.map((p) => p.pageKey))) {
  const image = await loadImage('data/fig' + key + '.png')
  for (const p of panels.filter((p) => p.pageKey === key))
    await inspect(image, p.rect, 'development', p.id, p.figure + ' ' + p.view)
}
const counts = []
for (const { name } of settings) {
  for (const group of groups) {
    const views = examples.filter((v) => v.group === group)
    const row = { variant: name, group, total: views.length, ok: 0, warn: 0, reject: 0 }
    for (const view of views) row[view.results[name].level]++
    counts.push(row)
  }
}
if (process.argv.includes('--json')) console.log(JSON.stringify({ settings, counts, examples }, null, 2))
else {
  console.table(counts)
  for (const example of examples) {
    const { original } = example.results
    if (original.level !== 'ok' || example.group === 'schematic')
      console.log(example.id, example.view, original.level, original.code)
  }
  console.log(
    'The JPEG run uses the same crops at reduced size and quality. Use --json for per-view measurements.'
  )
}
