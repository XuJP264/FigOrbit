// Evaluate a frozen FigOrbit checkout on independently ray-traced PyMOL images.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { PNG } from 'pngjs'
import { loadModel } from '../coordinates.mjs'
import { register } from '../../src/match.js'
import { rankJoint } from '../../src/joint.js'
import { inferColors } from '../../src/colors.js'
import { inspectFigure } from '../../src/quality.js'

const file = (path) => new URL(path, import.meta.url)
const read = (path) => readFileSync(file(path))
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')
const work = process.argv.includes('--rendered') ? '../../.work/cameras/' : 'fixtures/'
const manifest = JSON.parse(read(work + 'manifest.json'))
const sources = ['match', 'joint', 'colors', 'quality', 'structure', 'case'].map(
  (name) => '../../src/' + name + '.js'
)
const hashes = Object.fromEntries(
  [...sources, '../coordinates.mjs'].map((path) => [path, sha256(read(path))])
)
const packages = Object.fromEntries(
  ['ngl', 'pngjs'].map((k) => [k, JSON.parse(read('../../node_modules/' + k + '/package.json')).version])
)

// Independent metrology on row-major matrices mapping world to camera.
// This product maps camera A coordinates into camera B coordinates.
function relative(a, b) {
  return Array.from({ length: 9 }, (_, i) => {
    const u = 3 * Math.floor(i / 3),
      v = 3 * (i % 3)
    return [0, 1, 2].reduce((s, j) => s + b[u + j] * a[v + j], 0)
  })
}
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1]
function degrees(a, b = identity) {
  const m = relative(a, b)
  return (Math.acos(Math.min(1, Math.max(-1, (m[0] + m[4] + m[8] - 1) / 2))) * 180) / Math.PI
}
function checkRotation(r) {
  assert.equal(r.length, 9)
  const [a, b, c, d, e, f, g, h, i] = r
  assert(Math.abs(a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g) - 1) < 1e-5)
  assert(relative(r, r).every((v, j) => Math.abs(v - identity[j]) < 1e-5))
}
function hue(hex) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16))
  const hi = Math.max(r, g, b),
    d = hi - Math.min(r, g, b)
  if (!d) return null
  return (360 + 60 * (r === hi ? (g - b) / d : g === hi ? 2 + (b - r) / d : 4 + (r - g) / d)) % 360
}
function hueError(a, b) {
  if (hue(a) === null || hue(b) === null) return null
  const delta = Math.abs(hue(a) - hue(b))
  return Math.min(delta, 360 - delta)
}

// Camera matrices, axis labels, deposited palette and PDB names are absent here.
function estimatePair(points, defaults, images, magnitude) {
  const fits = images.map((image) => {
    try {
      return register({ points, image, hues: [], surface: false })
    } catch (e) {
      return { poses: [], error: e.message }
    }
  })
  const { solutions, warning } = rankJoint(fits, [[0, 1, magnitude]])
  function color(indices) {
    if (!indices || fits.some((fit) => !fit.poses.length)) return null
    const views = fits.map((fit, i) => ({
      image: images[i],
      pose: fit.poses[indices[i]],
      center: fit.center,
      hues: [],
      surface: false
    }))
    return inferColors({ points, views, defaults })
  }
  const independent = fits.map((f) => (f.poses.length ? 0 : null))
  const joint = solutions[0]?.indices || [null, null]
  return {
    fits,
    solutions,
    warning,
    independent,
    joint,
    independentColors: color(independent),
    jointColors: color(joint)
  }
}

function score(pair, record, model) {
  const images = pair.views.map((v) => {
    const image = PNG.sync.read(read(work + 'images/' + v.filename))
    assert.equal(image.width, manifest.width)
    assert.equal(image.height, manifest.width)
    const rgb = image.data.filter((_, i) => i % 4 !== 3)
    assert.equal(sha256(rgb), v.rgbSha256)
    return image
  })
  const preflight = images.map((image) => {
    const { level, code } = inspectFigure(image)
    return { level, code }
  })
  const response = estimatePair(
    model.points,
    model.groups.map((g) => g.color),
    images,
    pair.degrees
  )
  const [a, b] = pair.views.map((v) => v.r)
  checkRotation(a)
  checkRotation(b)
  assert(Math.abs(degrees(a, b) - pair.degrees) < 1e-6)
  const actualRelative = relative(a, b)
  const views = pair.views.map((v, i) => {
    const fit = response.fits[i]
    assert(!fit.colored)
    const candidates = fit.poses.map((p) => {
      checkRotation(p.r)
      return { ...p, errorDeg: degrees(v.r, p.r) }
    })
    return {
      ...v,
      preflight: preflight[i],
      failure: fit.error || null,
      candidates,
      bestOfThreeDeg: candidates.length ? Math.min(...candidates.map((c) => c.errorDeg)) : null
    }
  })
  function evaluate(indices, colors) {
    const predicted = indices.map((j, i) => views[i].candidates[j])
    const [u, v] = predicted
    const angle = u && v ? degrees(u.r, v.r) : null
    return {
      indices,
      absoluteDeg: predicted.map((c) => c?.errorDeg ?? null),
      angleDeg: angle,
      residualDeg: angle === null ? null : Math.abs(angle - pair.degrees),
      relativeSO3Deg: u && v ? degrees(actualRelative, relative(u.r, v.r)) : null,
      colors: model.groups.map(({ chain }, i) => {
        const guess = colors?.[i]
        return {
          chain,
          ...guess,
          hueDeg: guess?.reliable ? hueError(guess.color, record.colors[chain]) : null
        }
      })
    }
  }
  return {
    ...pair,
    views,
    independent: evaluate(response.independent, response.independentColors),
    joint: evaluate(response.joint, response.jointColors),
    warning: response.warning,
    solutions: response.solutions
  }
}

const hit = (value) => Number.isFinite(value) && value <= 15
function metric(values) {
  const valid = values.filter(Number.isFinite).sort((a, b) => a - b)
  const n = valid.length
  return {
    n: values.length,
    valid: n,
    within15: valid.filter(hit).length,
    medianDeg: n ? (valid[Math.floor((n - 1) / 2)] + valid[Math.floor(n / 2)]) / 2 : null
  }
}
function summary(pairs) {
  function method(name) {
    const results = pairs.map((p) => p[name])
    const colors = results.flatMap((r) => r.colors)
    const multi = results.filter((r) => r.colors.length > 1).flatMap((r) => r.colors)
    return {
      absolute: metric(results.flatMap((r) => r.absoluteDeg)),
      bothWithin15: results.filter((r) => r.absoluteDeg.every(hit)).length,
      residual: metric(results.map((r) => r.residualDeg)),
      relativeSO3: metric(results.map((r) => r.relativeSO3Deg)),
      hue: metric(colors.map((c) => c.hueDeg)),
      multiChainHue: metric(multi.map((c) => c.hueDeg))
    }
  }
  const views = pairs.flatMap((p) => p.views)
  return {
    pairs: pairs.length,
    views: views.length,
    preflight: Object.fromEntries(
      Object.entries(Object.groupBy(views, (v) => v.preflight.level)).map(([k, v]) => [k, v.length])
    ),
    touchesEdge: views.filter((v) => v.touchesEdge).length,
    bestOfThree: metric(views.map((v) => v.bestOfThreeDeg)),
    independent: method('independent'),
    joint: method('joint'),
    changedPairs: pairs.filter((p) => p.joint.indices.some((i) => i > 0)).length,
    withWarning: pairs.filter((p) => p.warning).length
  }
}

const records = []
for (const record of manifest.records) {
  const raw = gunzipSync(read(work + 'cif/' + record.pdb + '.cif.gz'))
  assert.equal(sha256(raw), record.cifSha256)
  const model = await loadModel({ pdb: record.pdb }, raw)
  assert(!model.known)
  assert.deepEqual(model.groups.map((g) => g.chain).sort(), Object.keys(record.colors).sort())
  const pairs = record.pairs.map((pair) => score(pair, record, model))
  model.structure.dispose()
  records.push({ ...record, matchedCA: model.points.length, pairs })
  console.log('scored', record.pdb)
}
const total = summary(records.flatMap((r) => r.pairs))
const versions = { ...manifest.versions, node: process.version, ...packages }
const report = { ...manifest, versions, hashes, summary: total, records }
writeFileSync(file('results.json'), JSON.stringify(report) + '\n')
console.log(JSON.stringify(total, null, 2))
