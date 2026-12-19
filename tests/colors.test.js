import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inferColors } from '../src/colors.js'
import { register } from '../src/match.js'
import { fixture } from './fixture.js'

const defaults = ['#999999', '#777777', '#333333']
const center = [17, -29, 6]
const front = [1, 0, 0, 0, 1, 0, 0, 0, 1]
const back = [-1, 0, 0, 0, 1, 0, 0, 0, -1]
const red = [248, 12, 20],
  blue = [19, 66, 207],
  green = [36, 181, 28],
  gray = [108, 108, 108]
function sheet(k, x, y, z) {
  const points = []
  for (let i = -20; i <= 20; i += 4)
    for (let j = -20; j <= 20; j += 4) {
      points.push([center[0] + x + i, center[1] + y + j, center[2] + z, k])
    }
  return points
}
// Two groups on top of each other and a third on the right. In the back
// view the x axis flips, and group 1 becomes visible in place of group 0.
const points = [...sheet(0, -30, 0, 3), ...sheet(1, -30, 0, -3), ...sheet(2, 30, 0, 0)]
function paint(getColor, { r = front, offset = 0 } = {}) {
  const width = 112 + offset,
    height = 112,
    data = new Uint8ClampedArray(4 * width * height)
  data.fill(255)
  for (let y = 34; y <= 78; y++)
    for (let x = 4; x <= 108; x++) {
      if (x > 48 && x < 64) continue
      const pixel = getColor(x, y)
      if (pixel) data.set(pixel, 4 * (y * width + x + offset))
    }
  return { image: { data, width, height }, pose: { r, x: 56, y: 56, s: 1 }, center }
}
const frontView = paint((x) => (x < 56 ? red : green))
const backView = paint((x) => (x < 56 ? green : blue), { r: back })
const infer = (...views) => inferColors({ points, views, defaults })

test('z buffer excludes hidden groups, and a second view can reveal them', () => {
  const single = infer(frontView)
  assert.deepEqual(
    single.map((p) => p.color),
    ['#f80c14', defaults[1], '#24b51c']
  )
  assert.deepEqual(single[1], { color: defaults[1], support: 0, reliable: false, confidence: 0 })
  const fused = infer(frontView, backView)
  assert.deepEqual(
    fused.map((p) => p.color),
    ['#f80c14', '#1342cf', '#24b51c']
  )
  assert(fused.every((p) => p.reliable && p.confidence > 0 && p.confidence <= 1))
  assert.equal(fused[2].support, 2 * single[2].support)
})

test('conflicting views, neutral or sparse evidence preserve the fallback color', () => {
  const conflict = infer(
    frontView,
    paint((x) => (x < 56 ? blue : green))
  )
  assert.equal(conflict[0].reliable, false)
  assert.equal(conflict[0].color, defaults[0])
  assert(conflict[0].support > 0)
  assert.equal(conflict[2].color, '#24b51c')
  for (const result of [
    infer(),
    infer(paint(() => gray)),
    infer(paint((x, y) => (y === 56 ? red : gray)))
  ]) {
    assert(result.every((p) => !p.reliable))
    assert.deepEqual(
      result.map((p) => p.color),
      defaults
    )
  }
  assert.equal(inferColors({ points: [points[0]], defaults, views: [frontView] })[0].reliable, false)
})

test('projection preserves the up axis, scale and translation after a quarter turn', () => {
  const image = { width: 112, height: 112, data: new Uint8ClampedArray(112 * 112 * 4).fill(255) }
  for (let y = 4; y <= 108; y++)
    for (let x = 34; x <= 78; x++) {
      if (y > 48 && y < 64) continue
      image.data.set(y < 56 ? green : red, 4 * (y * 112 + x))
    }
  const view = { image, pose: { r: [0, -1, 0, 1, 0, 0, 0, 0, 1], x: 66, y: 67, s: 2 }, center }
  const shifted = points.map(([x, y, z, k]) => [
    center[0] + (x - center[0] + 11) / 2,
    center[1] + (y - center[1] + 10) / 2,
    z,
    k
  ])
  const result = inferColors({ points: shifted, views: [view], defaults })
  assert.deepEqual(
    result.map((p) => p.color),
    ['#f80c14', defaults[1], '#24b51c']
  )
  assert(result[0].support > 1700 && result[2].support > 1700)
})

test('a multicolored single chain is not flattened to one arbitrary hue', () => {
  const chain = points.map(([x, y, z]) => [x, y, z, 0])
  const [result] = inferColors({ points: chain, views: [frontView], defaults })
  assert(result.support > 3000)
  assert.equal(result.reliable, false)
  assert.equal(result.color, defaults[0])
})

test('red hue wraps through 0° and survives shading, noise and off-template annotations', () => {
  const noisy = paint(
    (x, y) => {
      if (x > 56) return green
      if (y % 9 === 0) return blue
      return x % 2 ? red : [175, 12, 3]
    },
    { offset: 85 }
  )
  noisy.image.data.set(blue, 4 * (5 * noisy.image.width + 3))
  noisy.hues = [120, 0, 55, 170]
  const result = infer(noisy)
  assert(result[0].reliable)
  assert.equal(result[0].color, '#f80c14')
  assert.equal(result[2].color, '#24b51c')
})

test('Cas13d Fig. 1c views recover the six dominant display hues from real pixels', () => {
  const inputs = [fixture(0), fixture(1)]
  const views = inputs.map((input) => {
    const { center, poses, colored } = register(input)
    assert(colored)
    return { ...input, center, pose: poses[0] }
  })
  const groups = inferColors({ points: inputs[0].points, views, defaults: Array(6).fill('#999999') })
  assert(groups.every((g) => g.reliable))
  // Validate the measured hue against the figure palette. These known
  // domain hues also aided registration; this is only a regression test.
  groups.forEach(({ color }, k) => {
    const [r, g, b] = color.match(/\w\w/g).map((x) => parseInt(x, 16))
    const h = ((Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI + 360) % 360
    assert(Math.abs(h - inputs[0].hues[k]) < 8)
  })
})
