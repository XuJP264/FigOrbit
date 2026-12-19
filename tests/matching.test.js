import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import { fixture, readPoints, page } from './fixture.js'
import { register, angle } from '../src/match.js'
import { locatePanels, panelAt } from '../src/detect.js'
import { domainIndex, panels } from '../src/case.js'

test('all representative atoms are mapped; split domains and RNA are distinct', () => {
  for (const [id, n] of [
    ['6IV9', 924],
    ['6E9F', 943]
  ]) {
    const points = readPoints(id)
    assert.equal(points.length, n)
    assert(points.every((p) => p[3] >= 0))
    assert.equal(domainIndex('A', 156, id), domainIndex('A', 510, id))
    assert.equal(domainIndex('B', 1, id), 5)
  }
  assert.equal(domainIndex('C', 1, '6E9F'), 6)
  assert.equal(domainIndex('C', 1, '6IV9'), -1)
})

test('colored regions are independently located on the two intact pages', () => {
  for (const key of ['1', '7']) {
    const found = locatePanels(page(key))
    const seen = new Set()
    for (const {
      rect: [x, y, w, h]
    } of panels.filter((p) => p.pageKey === key)) {
      const roi = panelAt(found, x + w / 2, y + h / 2)
      assert(roi && !seen.has(roi))
      seen.add(roi)
    }
  }
})

test('independent registrations reproduce relative views in Fig. 1', () => {
  const r = panels.map((_, i) => {
    const result = register(fixture(i))
    assert(result.colored)
    const m = result.poses[0].r
    const det =
      m[0] * (m[4] * m[8] - m[5] * m[7]) -
      m[1] * (m[3] * m[8] - m[5] * m[6]) +
      m[2] * (m[3] * m[7] - m[4] * m[6])
    assert(Math.abs(det - 1) < 1e-6)
    return m
  })
  for (const [i, j, expected] of [
    [0, 1, 90],
    [2, 3, 90],
    [0, 2, 0],
    [1, 3, 0]
  ]) {
    const observed = angle(r[i], r[j])
    console.log(
      panels[i].figure,
      panels[i].view,
      '↔',
      panels[j].figure,
      panels[j].view,
      observed.toFixed(2),
      '°'
    )
    assert(Math.abs(observed - expected) < 6)
  }
})

test('extra white margins leave an unchanged crop orientation invariant', () => {
  const input = fixture(0),
    a = input.image
  const b = new PNG({ width: a.width + 41, height: a.height + 70 })
  b.data.fill(255)
  PNG.bitblt(a, b, 0, 0, a.width, a.height, 22, 61)
  const r = register(input)
  const padded = register({ ...input, image: b })
  assert(angle(r.poses[0].r, padded.poses[0].r) < 0.001)
})

test('no template → silhouette mode; blank page → explicit failure', () => {
  const input = fixture(1)
  const result = register({ ...input, hues: [] })
  assert(!result.colored)
  assert(result.poses.length > 0)
  const empty = new PNG({ width: 150, height: 150 })
  empty.data.fill(255)
  assert.throws(() => register({ ...input, image: empty }), /像素/)
})
