import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectFigure } from '../src/quality.js'
import { fixture } from './fixture.js'
import { panels } from '../src/case.js'

function raster(fill, w = 160, h = 160) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(fill(x, y), 4 * (y * w + x))
  return { width: w, height: h, data }
}
const white = [255, 255, 255, 255]
function sphere(cx, cy, radius) {
  return (x, y) => {
    const a = (x - cx) / radius,
      b = (y - cy) / radius
    const z = Math.sqrt(1 - a * a - b * b)
    return Number.isFinite(z) ? [20 + 25 * z, 40 + 50 * z, 80 + 160 * z, 255] : white
  }
}
test('malformed, empty, transparent and monochrome crops cannot bypass the color floor', () => {
  for (const input of [
    null,
    { width: 5, height: 6, data: [] },
    raster(() => white),
    raster(() => [255, 0, 0, 0]),
    raster((x) => [x, x, x, 255])
  ]) {
    const result = inspectFigure(input)
    assert.equal(result.level, 'reject')
    assert.equal(result.canOverride, false)
    assert(Object.values(result.metrics).every(Number.isFinite))
  }
})
test('flat colored blocks are flagged with an explicit override, shaded single-color surfaces pass', () => {
  const diagram = raster((x, y) => {
    const v = Math.sin(x + y) * 2
    if (x < 16 || x > 144 || y < 25 || y > 135) return white
    return x < 80 ? [45 + v, 160 + v, 180 + v, 255] : [220 + v, 90 + v, 45 + v, 255]
  })
  const result = inspectFigure(diagram)
  assert.equal(result.level, 'reject')
  assert.equal(result.code, 'schematic')
  assert.equal(result.canOverride, true)
  assert.equal(inspectFigure(raster(sphere(80, 80, 60))).level, 'ok')
})
test('clipped, sparse or tiny inputs produce actionable warnings', () => {
  for (const [code, crop] of [
    ['clipped', raster(sphere(7, 80, 62))],
    ['sparse', raster(sphere(80, 80, 16))],
    ['small', raster(sphere(32, 32, 25), 64, 64)]
  ]) {
    const v = inspectFigure(crop)
    assert.equal(v.code, code)
    assert.equal(v.level, 'warn')
    assert(v.reason.length > 0 && v.canOverride)
  }
})
test('all original Cas13d development crops pass without an override', () => {
  for (const [i, p] of panels.entries())
    assert.equal(inspectFigure(fixture(i).image).level, 'ok', p.figure + ' ' + p.view)
})

test('large blank centers warn about occlusion without blocking hollow structures', () => {
  const shade = sphere(80, 80, 65)
  const image = raster((x, y) => (Math.abs(x - 80) < 35 && Math.abs(y - 80) < 35 ? white : shade(x, y)))
  const issue = inspectFigure(image)
  assert.equal(issue.code, 'gap')
  assert.equal(issue.level, 'warn')
})
