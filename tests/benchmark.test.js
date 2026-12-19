import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { digest, inventory } from '../benchmark/data.js'
import {
  overlap,
  pairPanels,
  evaluatePair,
  summary,
  summarize,
  chance,
  threshold
} from '../benchmark/metrics.js'
import { deposits, rankWithEvidence } from '../src/deposits.js'

test('deposition evidence recognizes links and mixed EMDB/PDB lists without collecting reference codes', () => {
  const sample =
    'Reference PDB: 6ABC. Models deposited in the Protein Data Bank (PDB) under accession codes EMD-12345 and 8xyz, respectively.'
  const result = deposits(sample, 9)
  assert.deepEqual(
    result.map((r) => [r.id, r.page]),
    [['8XYZ', 9]]
  )
  assert(result[0].snippet.includes('8xyz'))
  assert.deepEqual(deposits('PDB ID: 5XYZ in another study. EMDB EMD-1234. 2020.', 2), [])
  assert.deepEqual(
    deposits('https://www.rcsb.org/ structure/6AB2', 12).map((r) => r.id),
    ['6AB2']
  )
  assert.deepEqual(
    deposits('The atomic models were deposited under accession codes 6AC1, 6AC2 and 6AC3.', 4).map(
      (e) => e.id
    ),
    ['6AC1', '6AC2', '6AC3']
  )
})
test('evidence does not silently overwrite local choices or select a conflicting reference', () => {
  const params = { page: ['5ABC'], document: ['5ABC', '6ABC'], evidence: [{ id: '6ABC' }] }
  assert.equal(rankWithEvidence(params).suggested, '')
  assert.equal(rankWithEvidence({ ...params, selected: ['5ABC'] }).suggested, '5ABC')
  const doc = rankWithEvidence({ ...params, page: [] })
  assert.equal(doc.suggested, '')
  assert.equal(doc.choices[0].source, '存档线索')
})
test('boxes have one-to-one assignments and proposals can be reassigned', () => {
  const r = (x) => ({ rect: [x, 0, 10, 10] })
  assert.equal(overlap(r(0).rect, r(10).rect), 0)
  assert.equal(pairPanels([r(0), r(0)], [r(0)]).filter(Boolean).length, 1)
  assert.deepEqual(
    pairPanels([r(1), r(0)], [r(0), r(4)]).map((m) => m.j),
    [1, 0]
  )
})
test('relative rotation error, post-hoc combinations and missing predictions remain separate', () => {
  const a = { r: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
    b = { r: [0, 1, 0, -1, 0, 0, 0, 0, 1] }
  const fail = evaluatePair([{ poses: [a] }, { poses: [a, b] }], [0, 1, 90])
  const missing = evaluatePair([{ poses: [] }, { poses: [b] }], [0, 1, 90])
  const result = summary([fail, missing])
  assert.equal(result.total, 2)
  assert.equal(result.within, 0)
  assert.equal(result.missing, 1)
  assert.equal(result.median, 90)
  assert.equal(result.oracleWithin, 1)
  assert(Math.abs(chance(90) - 1 / 6) < 1e-12)
  assert.throws(() => evaluatePair([{ density: true, poses: [a] }, { poses: [b] }], [0, 1, 90]))
})
test('reference report is tied to its source files, original images and explicitly marked pairs', () => {
  const data = JSON.parse(read('benchmark/results.json', 'utf8')),
    entries = inventory()
  assert.equal(data.threshold, threshold)
  assert.equal(new Set(entries.map((p) => p.doi)).size, entries.length)
  assert.equal(data.papers.length, entries.length)
  for (const [file, hash] of Object.entries(data.sourceHashes))
    assert.equal(digest(read('src/' + file + '.js')), hash)
  for (const [i, p] of entries.entries()) {
    const r = data.papers[i]
    assert.equal(p.pdb, r.pdb)
    assert(!['6IV9', '6E9F'].includes(p.pdb))
    assert.equal(p.license, 'https://creativecommons.org/licenses/by/4.0/')
    assert.equal(digest(read(p.image)), r.hashes.image)
    assert.equal(digest(read(p.file)), r.hashes.annotation)
    assert.equal(p.views.length, r.views.length)
    assert.equal(new Set(p.pairs.flatMap(([a, b]) => [a, b])).size, p.views.length)
    for (const v of [...p.views, ...(p.control ? [p.control] : [])]) {
      const [x, y, w, h] = v.rect
      assert(
        x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= p.size[0] && y + h <= p.size[1],
        p.pdb + ' ' + v.name
      )
    }
    for (const [j, [a, b, t]] of p.pairs.entries()) {
      assert(a !== b && t > 0 && t <= 180)
      assert.deepEqual(evaluatePair(r.views, [a, b, t]), r.pairs[j])
    }
    assert.deepEqual(
      pairPanels(p.views, r.panels),
      r.views.map((v) => v.match)
    )
  }
  assert.deepEqual(summarize(data.papers), data.stats)
})
