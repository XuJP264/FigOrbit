import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paperIndex } from '../src/paper-ids.js'

const page = (number, ...items) => ({ number, width: 1100, height: 1400, items })
const line = (text, x, y, w = 810, h = 16) => ({ text, x, y, w, h })
const a = [120, 170, 310, 280],
  b = [600, 170, 310, 280]

test('uses the code above the individual image, not the first code on its page', () => {
  const query = paperIndex([
    page(
      2,
      line('(PDB code: 5def)', 630, 144, 138),
      line('PDB-ID: 1ABC', 180, 144, 128),
      line('Fig. 3. Structural comparison of the two complexes.', 105, 491)
    )
  ])
  assert.equal(query(2, a).id, '1ABC')
  assert.equal(query(2, b).id, '5DEF')
  assert.equal(query(2, b).page, 2)
  assert.match(query(2, b).snippet, /5def/)
  assert.deepEqual(
    query(2, b).choices.map((r) => r.id),
    ['5DEF', '1ABC']
  )
})

test('uses geometric caption and subfigure labels even when text is out of order', () => {
  const query = paperIndex([
    page(
      1,
      line('A', 95, 165, 15, 20),
      line('B', 574, 165, 15, 20),
      line('Folded structure (PDB code: 2XYZ).', 154, 510, 700),
      line('Fig. 2 | Comparison. (A) Partner (PDB: 1XYZ).', 90, 488),
      line('(B)', 90, 510, 49)
    )
  ])
  assert.equal(query(1, a).id, '1XYZ')
  assert.equal(query(1, b).id, '2XYZ')
  assert.equal(query(1, b).figure, '2b')
  assert.match(query(1, b).caption, /Folded/)
  assert.equal(query(1, [960, 88, 75, 77]).id, '')
})

test('a figure caption can supply a unique structure, even in a two-column document', () => {
  const query = paperIndex([
    page(
      1,
      line('Fig. 3. Model (PDB ID: pdb_00012abc).', 100, 502, 361),
      line('Figure 4. PDB code: 2ABC.', 580, 500, 355),
      line('Template PDB code: 9ZZZ.', 580, 610, 313)
    )
  ])
  assert.equal(query(1, a).id, 'pdb_00012abc')
  assert.equal(query(1, b).id, '2ABC')
})

test('caption split across columns is read by column, without mistaking the right half for a new caption', () => {
  const query = paperIndex([
    page(
      1,
      line('Fig. 1 | Architecture of the complex', 90, 500, 410),
      line('the atomic structure (PDB ID: 5F6Q).', 545, 500, 380),
      line('and close inspection of', 90, 523, 404)
    )
  ])
  assert.equal(query(1, b).id, '5F6Q')
  assert.match(query(1, b).caption, /inspection of the atomic/)
})

test('another figure can disambiguate an exact protein name but not a shared family or conformation', () => {
  const first = page(1, line('Figure 1. Overall structure of the Pqr12a–RNA binary complex.', 97, 495))
  const comparison = page(
    6,
    line('Fig. 7 Comparison. a Pqr12b ternary complex (PDB: 2XYQ).', 115, 520),
    line('b Pqr12a binary complex (PDB: 2XYP).', 115, 542)
  )
  const statement = page(
    9,
    line(
      'Coordinates were deposited in the Protein Data Bank under accession codes 2XYR and 2XYP.',
      95,
      260
    )
  )
  const result = paperIndex([first, comparison, statement])(1, a)
  assert.equal(result.id, '2XYP')
  assert.equal(result.page, 6)
  assert.match(result.source, /7b/)
  assert.match(result.snippet, /Pqr12a/)
  const another = page(5, line('Figure 5. Pqr12a in a second conformation (PDB code: 2XYR).', 95, 450))
  const ambiguous = paperIndex([first, comparison, another, statement])(1, a)
  assert.equal(ambiguous.id, '')
  assert.deepEqual(
    ambiguous.choices
      .slice(0, 2)
      .map((r) => r.id)
      .sort(),
    ['2XYP', '2XYR']
  )
})

test('unique deposit outranks a methods template but does not identify every comparison', () => {
  const statement = page(
    5,
    line('Atomic models were deposited in the Protein Data Bank under accession code 3XYZ.', 80, 320)
  )
  const template = page(2, line('The template (PDB ID: 7ABC) was used for refinement.', 80, 180))
  const drawing = page(1, line('Figure 2. Ribbon representation of the atomic model.', 100, 492))
  const comparison = page(3, line('Figure 3. Comparison of two structures.', 100, 490))
  const query = paperIndex([drawing, template, comparison, statement])
  assert.equal(query(1, a).id, '3XYZ')
  assert.equal(query(1, a).page, 5)
  assert.match(query(1, a).snippet, /3XYZ/)
  assert.equal(query(3, a).id, '')
  assert.equal(paperIndex([drawing, template])(1, a).id, '')
  const two = page(8, line('Models deposited in PDB under accession codes 3XYZ and 4XYZ.', 80, 400))
  assert.equal(paperIndex([drawing, two])(1, a).id, '')
})

test('do not silently assign a conflicting, unrelated, invalid, or missing code', () => {
  const query = paperIndex([
    page(1, line('Fig. 1. Structure (PDB ID: 3XYZ).', 90, 509), line('PDB ID: 8ABC', 195, 134, 125)),
    page(2, line('PDB 2023; EMD-1234; 1min; 5RNA; accession number 3HEL.', 100, 600)),
    page(3, line('Fig. 2. PDB codes 1ABC and 5DEF.', 95, 510)),
    page(4)
  ])
  assert.equal(query(1, a).id, '')
  assert.equal(query(3, a).id, '')
  assert.equal(query(4, a).id, '')
  assert.equal(query(42, a).id, '')
  assert.deepEqual(
    query(2, a)
      .choices.map((c) => c.id)
      .sort(),
    ['1ABC', '3XYZ', '5DEF', '8ABC']
  )
})

test('resolve multiple deposits only when the matching names are explicitly paired', () => {
  const structure = page(1, line('Fig. 1. Overall structure of Fdr-KXZ1 near the membrane.', 98, 502))
  const sentence =
    'The atomic models of Fdr-KXZ1 and KXZ1-X were deposited in PDB with accession codes 6ABC and 6ABD'
  const paired = page(3, line(sentence + ', respectively.', 90, 550))
  const unordered = page(3, line(sentence + '.', 90, 550))
  assert.equal(paperIndex([structure, paired])(1, a).id, '6ABC')
  assert.equal(paperIndex([structure, unordered])(1, a).id, '')
  const longer = page(1, line('Fig. 1. Overall structure of Fdr-KXZ1-bound protein.', 98, 502))
  assert.equal(paperIndex([longer, paired])(1, a).id, '')
})

test('a dataset title adjacent to its RCSB link can distinguish related structures', () => {
  const datasets = page(
    4,
    line('2023 Structure of the bovine KZR-XY (model) https://www.rcsb.org/structure/3YXA', 100, 90),
    line('2023 Structure of the bovine KZR-XY:CTD (model) https://www.rcsb.org/structure/3YXB', 100, 135)
  )
  const panel = page(1, line('Figure 2. Surface of the bovine KZR-XY:CTD.', 100, 500))
  const q = paperIndex([panel, datasets])(1, a)
  assert.equal(q.id, '3YXB')
  assert.equal(q.page, 4)
  assert.match(q.snippet, /KZR-XY:CTD/)
})

test('an explicit caption just above a view works, unrelated text higher up does not', () => {
  const query = paperIndex([
    page(1, line('Figure 6. Ribbon model (PDB ID: 3ABC)', 110, 120)),
    page(2, line('Figure 6. Ribbon model (PDB ID: 3ABC)', 110, 12)),
    page(3, line('图5蛋白结构，PDB编号：3ABC', 120, 512))
  ])
  assert.equal(query(1, a).id, '3ABC')
  assert.equal(query(2, a).id, '')
  assert.equal(query(3, a).id, '3ABC')
})
