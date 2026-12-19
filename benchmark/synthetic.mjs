import { inspectFigure } from '../src/quality.js'
// Deterministic, non-molecular camera check. All generated pairs are included.
// The reference transforms are used only for rendering and absolute evaluation.
import assert from 'node:assert/strict'
import { register, angle } from '../src/match.js'
import { rankJoint } from '../src/joint.js'
import { inferColors } from '../src/colors.js'

const occluded = process.argv.includes('--occluded')
const seed = 0x32026
let state = seed
function random() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0
  return state / 4294967296
}
const palette = ['#dc5648', '#1f9d77', '#3c6acb', '#e1a122']
function rgb(color) {
  return color
    .slice(1)
    .match(/../g)
    .map((h) => parseInt(h, 16))
}
function hue(color) {
  const [r, g, b] = rgb(color),
    v = Math.max(r, g, b),
    d = v - Math.min(r, g, b)
  if (!d) return null
  return (360 + 60 * (v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d)) % 360
}
function hueError(actual, expected) {
  const h = hue(actual)
  if (h === null) return null
  const d = Math.abs(h - hue(expected))
  return Math.min(d, 360 - d)
}

// Each group is a random cloud in a solid ellipsoid. The centers and points
// vary between trials and are fixed between the two views within a trial.
function phantom() {
  const groups = [
    [[-20, -5, 1], [14, 8, 6], 140],
    [[4, 2, 0], [12, 13, 10], 210],
    [[17, 19, -6], [8, 12, 9], 100],
    [[6, -12, 18], [8, 7, 12], 90]
  ]
  const points = []
  for (const [k, [center, radii, size]] of groups.entries()) {
    const origin = center.map((v) => v + 4 * random() - 2)
    for (let n = 0; n < size;) {
      const p = origin.map(() => 2 * random() - 1)
      if (Math.hypot(...p) > 1) continue
      points.push([...p.map((v, i) => origin[i] + radii[i] * v), k])
      n++
    }
  }
  return points
}

// Rotate the camera frame about its local x, y or z axis.
function turn(r, axis, a) {
  const i = ((axis + 1) % 3) * 3,
    j = ((axis + 2) % 3) * 3,
    t = r.slice()
  for (let k = 0; k < 3; k++) {
    t[i + k] = Math.cos(a) * r[i + k] - Math.sin(a) * r[j + k]
    t[j + k] = Math.sin(a) * r[i + k] + Math.cos(a) * r[j + k]
  }
  return t
}
function camera() {
  const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1]
  const a = turn(identity, 2, 2 * Math.PI * random())
  const b = turn(a, 1, Math.acos(2 * random() - 1))
  return turn(b, 2, 2 * Math.PI * random())
}

// An independent high-resolution orthographic sphere renderer. The nearest
// curved surface determines the sample, with diffuse shading toward top-left.
function render(points, r) {
  const width = 320,
    height = 320,
    radius = 2.6
  const data = new Uint8ClampedArray(4 * width * height).fill(255)
  const depth = new Float64Array(width * height).fill(-Infinity)
  const colors = palette.map(rgb)
  const projected = points.map(([x, y, z, k]) => {
    const dot = (i) => r[i] * x + r[i + 1] * y + r[i + 2] * z
    return [dot(0), -dot(3), dot(6), k]
  })
  const extent = Math.max(...projected.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))))
  const scale = (0.46 * width) / (extent + radius)
  const px = radius * scale
  for (const [u, v, z, k] of projected) {
    const x = width / 2 + u * scale,
      y = height / 2 + v * scale
    for (let b = Math.ceil(y - px); b <= y + px; b++)
      for (let a = Math.ceil(x - px); a <= x + px; a++) {
        const nx = (a - x) / px,
          ny = (b - y) / px,
          nz2 = 1 - nx * nx - ny * ny
        if (nz2 < 0) continue
        const nz = Math.sqrt(nz2),
          d = z + radius * nz,
          index = b * width + a
        if (d <= depth[index]) continue
        depth[index] = d
        const light = 0.45 + 0.55 * Math.max(0, -0.36 * nx - 0.48 * ny + 0.8 * nz)
        for (let c = 0; c < 3; c++) data[4 * index + c] = colors[k][c] * light
      }
  }
  // Fixed stress variant: hide the center quarter of both image planes.
  // This is 25% of the canvas area, potentially much more of the foreground.
  if (occluded) {
    for (let y = height / 4; y < (3 * height) / 4; y++)
      data.fill(255, 4 * (y * width + width / 4), 4 * (y * width + (3 * width) / 4))
  }
  return { data, width, height }
}
function trial(i) {
  const points = phantom(),
    first = camera()
  const degrees = i % 2 === 0 ? 90 : 135,
    axis = Math.floor(i / 2) % 2
  const truth = [first, turn(first, axis, (degrees * Math.PI) / 180)]
  assert(Math.abs(angle(...truth) - degrees) < 1e-6)
  const images = truth.map((r) => render(points, r))
  const results = images.map((image) => register({ points, image, hues: [], surface: false }))
  const { solutions, warning } = rankJoint(results, [[0, 1, degrees]])
  if (!solutions.length) throw Error('No joint estimate for trial ' + (i + 1) + '. ' + warning)
  function evaluate(indices) {
    const views = results.map(({ poses, center }, j) => ({
      pose: poses[indices[j]],
      center,
      image: images[j],
      surface: false,
      hues: []
    }))
    const colors = inferColors({ points, views, defaults: palette.map(() => '#999999') })
    return {
      indices,
      estimatedRotations: views.map((v) => v.pose.r),
      cameraErrors: views.map(({ pose }, j) => angle(pose.r, truth[j])),
      relativeError: Math.abs(angle(views[0].pose.r, views[1].pose.r) - degrees),
      swatches: colors.map((swatch, k) => ({
        ...swatch,
        hueError: swatch.reliable ? hueError(swatch.color, palette[k]) : null
      }))
    }
  }
  return {
    trial: i + 1,
    degrees,
    axis: 'xy'[axis],
    truth,
    checks: images.map((image) => inspectFigure(image).code),
    independent: evaluate([0, 0]),
    joint: evaluate(solutions[0].indices),
    warning
  }
}
function median(values) {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b)
  return a.length ? (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2 : null
}
function aggregate(results) {
  const errors = results.flatMap((r) => r.cameraErrors)
  const swatches = results.flatMap((r) => r.swatches)
  const reliable = swatches.filter((c) => c.reliable)
  const hues = reliable.map((c) => c.hueError)
  const within15 = (v) => Number.isFinite(v) && v <= 15
  return {
    cameras: errors.length,
    camerasWithin15: errors.filter(within15).length,
    medianCameraError: median(errors),
    maxCameraError: Math.max(...errors),
    pairsBothWithin15: results.filter((r) => r.cameraErrors.every(within15)).length,
    pairsRelativeWithin15: results.filter((r) => within15(r.relativeError)).length,
    groups: swatches.length,
    reliable: reliable.length,
    fallback: swatches.length - reliable.length,
    reliableHueWithin15: hues.filter(within15).length,
    medianReliableHueError: median(hues)
  }
}
const trials = Array.from({ length: 8 }, (_, i) => trial(i))
const summary = Object.fromEntries(
  ['independent', 'joint'].map((mode) => [mode, aggregate(trials.map((t) => t[mode]))])
)
if (process.argv.includes('--json'))
  console.log(JSON.stringify({ seed, palette, occluded, summary, trials }, null, 2))
else {
  console.log(
    occluded
      ? 'Stress test with 25% of the canvas hidden.'
      : 'Clean synthetic views. Pass --occluded to mask the central quarter.'
  )
  const fmt = (result) => result.cameraErrors.map((v) => v.toFixed(1)).join(' / ')
  console.table(
    trials.map((t) => ({
      trial: t.trial,
      turn: t.degrees,
      axis: t.axis,
      independent: fmt(t.independent),
      joint: fmt(t.joint),
      selected: t.joint.indices.map((j) => j + 1).join(' / ')
    }))
  )
  const rows = Object.keys(summary.independent).map((metric) => ({
    metric,
    independent: Number(summary.independent[metric]?.toFixed(2) ?? NaN),
    joint: Number(summary.joint[metric]?.toFixed(2) ?? NaN)
  }))
  console.table(rows)
  console.log(
    'Preflight indicators:',
    trials
      .flatMap((t) => t.checks)
      .reduce((counts, c) => {
        counts[c] = (counts[c] || 0) + 1
        return counts
      }, {})
  )
  console.log(
    'Angles and hue errors in degrees. Relative turn supplied to ranking; absolute orientations withheld. Fallback swatches excluded from hue metrics. Use --json for per-trial results.'
  )
}
