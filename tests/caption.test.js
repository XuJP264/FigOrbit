import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planPage, positionedIds, singleUnitCaption } from '../src/paper-caption.js'

function group(text, ids, records = [], n = ids.length) {
  return Array.from({ length: n }, (_, i) => ({
    id: '',
    rect: [42 + 210 * i, 100, 200, 190],
    match: {
      id: '',
      figure: '3',
      reason: '多结构比较',
      fullCaption: text,
      caption: text,
      choices: [...ids.map((id) => ({ id, page: 4, source: '图 3 图注' })), ...records],
      deposits: records.map((c) => c.id),
      captionIds: ids
    }
  }))
}

test('uses positions rather than mention order in a caption', () => {
  const row = group('Protein fold (PDB 2YYY; right) versus domain (PDB 1XXX; left).', ['2YYY', '1XXX'])
  planPage(row.reverse())
  assert.deepEqual(
    row.map((p) => p.id),
    ['2YYY', '1XXX']
  )
  assert.equal(row[0].match.source, '图注方位与排版')
  assert.deepEqual(positionedIds('PDB 2DEF (right) and PDB 1ABC (left)', ['2DEF', '1ABC']), {
    axis: 0,
    ids: ['1ABC', '2DEF']
  })
  assert.deepEqual(positionedIds('Structure. Top: PDB 1ABC. Bottom: PDB 2DEF.', ['2DEF', '1ABC']), {
    axis: 1,
    ids: ['1ABC', '2DEF']
  })
  assert.deepEqual(positionedIds('从左到右分别是结构 1ABC、3HIJ、2DEF。', ['2DEF', '3HIJ', '1ABC']), {
    axis: 0,
    ids: ['1ABC', '3HIJ', '2DEF']
  })
})
test('missing panel, unlabelled order, duplicate direction or conflicting IDs never create a position link', () => {
  const ids = ['1ABC', '2DEF', '3GHI']
  const short = group('Protein structures from left to right: 1ABC, 2DEF, 3GHI.', ids, [], 2)
  planPage(short)
  assert(short.every((p) => !p.id))
  assert.equal(positionedIds('Structures of 1ABC and 2DEF.', ids), undefined)
  assert.equal(positionedIds('Left: 1ABC. Left: 2DEF.', ids), undefined)
  const row = group('Protein structures from left to right: 1ABC, 2DEF, 3GHI.', ids)
  row[1].id = '3GHI'
  planPage(row)
  assert.deepEqual(
    row.map((p) => p.id),
    ['', '3GHI', '']
  )
})
test('full variant labels distinguish different deposited constructs', () => {
  const records = ['2DEF', '1ABC', '5KLM'].map((id) => ({
    id,
    page: 8,
    source: '存档记录',
    snippet: '2DEF (WT), 1ABC (WT•Zn 2+ ), 5KLM (A43P•Zn 2+ )'
  }))
  const [p] = group('Cartoon representation of WT•Zn2+ in the active form.', [], records, 1)
  planPage([p])
  assert.equal(p.id, '1ABC')
  assert.equal(p.match.page, 8)
})
test('panel order alone can produce a preview but cannot verify a link', () => {
  const row = group(
    'Protein crystal structures. (a) Type I structure. (b) Type II structure.',
    [],
    ['1XYZ', '2XYZ'].map((id) => ({
      id,
      page: 1,
      source: '首页 PDB 记录',
      snippet: 'PDB reference · reductase, type I structure, 1xyz; type II structure, 2xyz'
    })),
    2
  )
  row[1].match.mark = 'a'
  row[1].match.part = 'Type I structure.'
  planPage(row)
  assert.deepEqual(
    row.map((p) => p.suggestion.id),
    ['1XYZ', '2XYZ']
  )
  assert(row.every((p) => !p.id && !p.match.id))
})
test('one matching UniProt prediction remains a prediction, with no fallback to an unrelated PDB', () => {
  const [p] = group('AlphaFold model of P12345.', [], [], 1)
  p.match.predictions = [{ id: 'AF-P12345-F1', source: 'UniProt' }]
  planPage([p])
  assert.equal(p.suggestion.id, 'AF-P12345-F1')
  assert.equal(p.id, '')
  for (const text of [
    'Superposition of two structures.',
    'AlphaFold prediction modeled on PDB 1ABC.',
    'Western blot of a protein.'
  ]) {
    const [item] = group(text, [], [{ id: '1ABC' }], 1)
    planPage([item])
    assert(!item.suggestion && !item.id && !item.compareIds)
  }
})

test('a caption describing multiple copies keeps the complete model', () => {
  const source = '图注方位与排版'
  assert(singleUnitCaption({ source, caption: 'Comparison of three domains from different species.' }))
  assert(singleUnitCaption({ caption: 'Structure of the monomer.' }))
  for (const caption of [
    'Three monomers in the asymmetric unit.',
    'A channel with monomers. (C) A single monomer.',
    'A dimer built from a single chain.',
    'Monomer in contact with chain B.'
  ])
    assert.equal(singleUnitCaption({ source, caption }), false)
  assert.equal(singleUnitCaption({ caption: 'Domain comparison.' }), false)
})
