import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { digest } from '../benchmark/data.js'
import { planViews, makeSession, analysisData } from '../src/workspace.js'
import { rankJoint } from '../src/joint.js'
import { angle } from '../src/match.js'

const baseline = read('benchmark/results.json')
const { papers } = JSON.parse(baseline)
const report = JSON.parse(read('benchmark/v3-results.json'))
test('a multi-view session uses one camera at B and maintains its independent baseline', () => {
  const views = papers.find((p) => p.pdb === '6G1K').views.slice(3)
  const { options } = planViews(views, [90, 180])
  assert.deepEqual(options[1].indices, [0, 0, 0])
  assert(options[0].edges.every((e) => e.error < 1))
  assert(options[1].edges[0].error > 80)
  for (const o of options) {
    const cameras = o.indices.map((i, j) => views[j].poses[i].r)
    assert.equal(o.edges[0].value, angle(cameras[0], cameras[1]))
    assert.equal(o.edges[1].value, angle(cameras[1], cameras[2]))
  }
  assert.throws(() => planViews(views, [90]))
  assert.throws(() => planViews(views, [90, 181]))
  assert.throws(() => makeSession({ id: '6G1K' }, [{ id: '6IV9' }], [views[0]], []))
})
test('reported groups reproduce the joint recommendation, source checks and color fallback counts', () => {
  assert.equal(digest(baseline), report.baseline)
  for (const [file, hash] of Object.entries(report.hashes)) assert.equal(digest(read(file)), hash)
  const { groups, stats } = report.replay
  for (const group of groups) {
    const p = papers.find((p) => p.pdb === group.pdb)
    const ids = group.views.map((v) => v.index)
    const input = ids.map((i) => p.views[i])
    const constraints = group.pairs.map((e) => [ids.indexOf(e.a), ids.indexOf(e.b), e.reference])
    const actual = rankJoint(input, constraints)
    assert.equal(actual.warning, group.warning)
    const r = actual.solutions[0]
    assert.deepEqual(
      group.views.map((v) => v.poseIndex),
      r.indices
    )
    assert.deepEqual(
      group.colors.map((c) => c.chain),
      p.chains
    )
    for (const c of group.colors) {
      assert.match(c.color, /^#[\da-f]{6}$/i)
      assert(c.confidence >= 0 && c.confidence <= 1)
      assert.equal(c.reliable, c.confidence >= 0.55)
    }
  }
  const all = groups.flatMap((g) => g.colors)
  assert.deepEqual(stats.all.palette, {
    supported: all.filter((c) => c.reliable).length,
    total: all.length
  })
})
test('export retains explicit conflicts, current choices and no private image metadata', () => {
  const options = [{ name: '独立首选', edges: [{ error: 42 }], indices: [0] }]
  const data = analysisData({
    choice: 0,
    options,
    items: [{ name: 'private', quality: { level: 'warn', reason: 'ID conflict' }, canvas: 'pixels' }],
    results: [papers[0].views[0]],
    model: { groups: [], id: papers[0].pdb },
    colors: () => [],
    defaults: [],
    auto: false
  })
  assert.match(data.warning, /ID conflict/)
  assert.match(data.warning, /15°/)
  assert.doesNotMatch(JSON.stringify(data), /private|pixels/)
})
