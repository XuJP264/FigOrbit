import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rankJoint } from '../src/joint.js'
import { angle } from '../src/match.js'

function pose(degrees, score = 0.45) {
  const radians = (degrees * Math.PI) / 180,
    c = Math.cos(radians),
    s = Math.sin(radians)
  return { r: [c, -s, 0, s, c, 0, 0, 0, 1], score }
}
const view = (...poses) => ({ poses })
const close = (actual, expected) => assert(Math.abs(actual - expected) < 1e-5, actual + ' ≠ ' + expected)

test('joint ranking resolves visual near-ties without forcing a poor visual candidate', () => {
  const a = view(pose(0)),
    b = view(pose(20), pose(93, 0.444), pose(90, 0.1))
  const snapshot = structuredClone([a, b])
  const { solutions, warning } = rankJoint([a, b], [[0, 1, 90]])
  assert.deepEqual(solutions[0].indices, [0, 1])
  close(solutions[0].angles[0], 93)
  close(solutions[0].errors[0], 3)
  assert.equal(warning, '')
  assert.deepEqual([a, b], snapshot)
  assert(
    solutions.every((s, i) => s.score >= 0 && s.score <= 1 && (!i || s.score <= solutions[i - 1].score))
  )
  const mismatch = rankJoint([a, view(pose(20), pose(90, 0.1))], [[0, 1, 90]])
  assert.deepEqual(mismatch.solutions[0].indices, [0, 0])
  assert.match(mismatch.warning, /15°/)
})

test('shared views keep one camera across edges and constraint order is preserved', () => {
  const views = [
    view(pose(17), pose(0, 0.449)),
    view(pose(120), pose(90, 0.44)),
    view(pose(137), pose(150, 0.448))
  ]
  const edges = [
    [2, 1, 60],
    [0, 1, 90]
  ]
  const { solutions } = rankJoint(views, edges)
  const first = solutions[0]
  assert.deepEqual(first.indices, [1, 1, 1])
  close(first.angles[0], 60)
  close(first.angles[1], 90)
  // Check the omitted edge against its known synthetic value.
  const [a, , c] = views.map((v, i) => v.poses[first.indices[i]].r)
  close(angle(a, c), 150)
  // A conflicting third edge is counted and flagged, not silently dropped.
  const inconsistent = rankJoint(views, [...edges, [0, 2, 100]])
  assert.match(inconsistent.warning, /15°/)
  close(inconsistent.solutions[0].errors[2], 50)
})

test('ties are flagged, duplicate poses are suppressed, and all candidates keep their source index', () => {
  const a = view(pose(0)),
    b = view(pose(90), pose(90), pose(-90))
  const { solutions, warning } = rankJoint([a, b], [[0, 1, 90]])
  assert.deepEqual(
    solutions.map((s) => s.indices),
    [
      [0, 0],
      [0, 2]
    ]
  )
  assert.match(warning, /接近/)
  for (const t of [0, 180]) {
    const { solutions } = rankJoint([a, view(pose(t))], [[0, 1, t]])
    close(solutions[0].errors[0], 0)
  }
})

test('invalid constraints, disconnected views and absent pose data return explicit warnings', () => {
  const a = view(pose(0))
  for (const [views, edges] of [
    [[a], []],
    [[a, a], []],
    [[a, a], [[1, 1, 90]]],
    [[a, a], [[0, 2, 90]]],
    [
      [a, a],
      [
        [0, 1, 90],
        [1, 0, 95]
      ]
    ],
    [[a, a], [[0, 1, NaN]]],
    [[a, a], [[0, 1, 181]]],
    [[a, a, a], [[0, 1, 90]]],
    [[a, view()], [[0, 1, 0]]],
    [[a, view(pose(90, NaN))], [[0, 1, 90]]]
  ]) {
    const result = rankJoint(views, edges)
    assert.deepEqual(result.solutions, [])
    assert(result.warning.length)
  }
})

test('bounded search handles a long chain deterministically', () => {
  const views = Array.from({ length: 18 }, () => view(pose(0), pose(90, 0.44), pose(180, 0.43)))
  const constraints = views.slice(1).map((_, i) => [i, i + 1, 0])
  const result = rankJoint(views, constraints)
  assert.equal(result.solutions.length, 3)
  assert(result.solutions[0].indices.every((k) => k === 0))
  assert.match(result.warning, /部分候选/)
  assert.deepEqual(rankJoint(views, constraints), result)
})
