import test from 'node:test'
import assert from 'node:assert/strict'
import { ground, decide, exportViews } from '../src/paper-infer.js'
import { panelScopes, splitLegend } from '../src/paper-layout.js'
import { chargeSurfaces } from '../src/paper-vision.js'
const item = (text, x, y, w = 320, h = 16) => ({ text, x, y, w, h })
function example(text, body, marks = ['a', 'b']) {
  const items = [
    item('New crystal structure of protein ProtZ', 40, 16),
    item(text, 55, 400, 640),
    item(body, 50, 630, 540)
  ]
  const rec = {
    number: 1,
    items,
    width: 800,
    height: 1000,
    labels: marks.map((m, i) => item(m, 60 + i * 300, 100, 12, 15))
  }
  rec.panels = marks.map((m, i) => ({
    rec,
    rect: [65 + i * 300, 110, 225, 250],
    match: {
      figure: '2',
      reason: '结构叠合',
      blocked: true,
      fullCaption: text,
      choices: [],
      deposits: []
    }
  }))
  return rec
}
const chosen = (p) => p.suggestion?.id || p.id
test('match the row to its caption before attributing a state, independent of deposit order', () => {
  for (const [one, two] of [
    ['1AAA', '2BBB'],
    ['7ABC', '3XYZ']
  ]) {
    const rec = example(
      'Figure 2. ProtZ structures. a The ProtZ form Q3-bound. b The ProtZ form R2-bound.',
      'The atomic models of R2 and Q3 are under PDB codes ' + two + ' and ' + one + ', respectively.'
    )
    decide(rec, ground([rec]))
    assert.deepEqual(rec.panels.map(chosen), [one, two])
    assert.equal(rec.panels[0].inference.layout, 'glyph')
  }
})
test('scoped overlay and repeated views are distinct from an article-wide match', () => {
  const rec = example(
    'Figure 2. Structure of ProtZ. (A) cartoon of ProtZ. (B) superposition of our model with the crystal structure (PDB: 3AAA).',
    'The coordinates were deposited in the PDB under accession code 6ABC.'
  )
  decide(rec, ground([rec]))
  assert.deepEqual(rec.panels.map(chosen), ['6ABC', '6ABC'])
  assert.deepEqual(rec.panels[0].overlay, [])
  assert.deepEqual(rec.panels[1].overlay, ['3AAA'])
  const m = exportViews(rec.panels)
  assert.deepEqual(m.panels[1].normalized, [365 / 800, 0.11, 225 / 800, 0.25])
  assert.equal(m.panels[1].status, 'preview')
  assert.deepEqual(m.panels[1].opened, [])
  assert(!JSON.stringify(m).includes('ProtZ'))
})
test('side legend, grouped clauses, case and suffix positions', () => {
  const parsed = splitLegend('Fig. 3 | ABC. a, b The same view. c is rotated. d–f Side views.')
  assert.equal(parsed.sections.size, 6)
  assert.equal(parsed.sections.get('a'), parsed.sections.get('b'))
  const page = example('', '', ['a'])
  page.panels[0].match.figure = ''
  page.items = [
    item('Figure 2.', 305, 112, 80),
    item('Cartoon representation of ProtZ in blue.', 305, 130, 330)
  ]
  assert.equal(panelScopes(page).get(page.panels[0]).figure, '2')
})
test('do not assign the only primary deposit to diagrams, predictions or references', () => {
  for (const desc of [
    'Schematic of ProtZ domains',
    'AlphaFold model of ProtZ',
    'Previously published structure of ProtZ',
    'Western blot of ProtZ'
  ]) {
    const page = example(
      'Figure 2. ' + desc + '.',
      'The atomic model was deposited in PDB under accession code 6ABC.',
      ['a']
    )
    decide(page, ground([page]))
    assert(!chosen(page.panels[0]))
  }
})
test('a manual assignment wins and competing states without evidence stay unresolved', () => {
  const page = example(
    'Fig. 2. ProtZ structures. (A) Cartoon of ProtZ. (B) Cartoon of ProtZ.',
    'The structures were deposited in the PDB under accession codes 1AAA and 2BBB.'
  )
  Object.assign(page.panels[0], { id: '1CCC', corrected: true })
  decide(page, ground([page]))
  assert.equal(page.panels[0].id, '1CCC')
  assert(!chosen(page.panels[1]))
})
test('uniform red/blue bar does not generate an electrostatic surface', () => {
  const data = new Uint8ClampedArray(4 * 220 * 200)
  for (let i = 0; i < data.length; i += 4) data.set(i % 8 ? [170, 0, 0, 255] : [0, 0, 170, 255], i)
  assert.deepEqual(
    chargeSurfaces({ width: 220, height: 200, data }, [{ text: 'Electrostatic surface' }]),
    []
  )
})

import { conflictsWithCitation } from '../src/paper-primary.js'
import { separateViews } from '../src/paper-vision.js'

test('A primary DOI mismatch is a conflict. Secondary citations and absent metadata are ignored.', () => {
  const cif = {
    categories: {
      citation: {
        rowCount: 2,
        getField: (k) => ({
          str: (i) =>
            ({ id: ['secondary', 'primary'], pdbx_database_id_DOI: ['10.1234/old', '10.1234/new'] })[k][
              i
            ]
        })
      }
    }
  }
  assert.equal(conflictsWithCitation(cif, { doi: '10.1234/NEW' }), false)
  assert.equal(conflictsWithCitation(cif, { doi: '10.1234/old' }), true)
  assert.equal(conflictsWithCitation({}, { doi: '10.1234/other' }), false)
})
test('suffix clauses resolve different ligands, Roman numerals and reference models', () => {
  const a = splitLegend(
    'Fig. 1 | Complexes. a, b Models of X with glucose (a, violet) and sorbitol (b, green). c Comparison.'
  )
  assert.match(a.sections.get('a'), /glucose/)
  assert.doesNotMatch(a.sections.get('a'), /sorbitol/)
  assert.match(a.sections.get('b'), /sorbitol/)
  const b = splitLegend(
    'Figure 3 (a) Overall structure of X. Alignment with the old form (PDB entry 2AAA) shown in (b), and its second form (PDB entry 3BBB) in (c).'
  )
  assert.deepEqual([...b.sections.keys()], ['a', 'b', 'c'])
  assert(!b.sections.get('a').includes('PDB'))
  assert(!b.sections.get('b').includes('3BBB'))
  assert.match(b.sections.get('c'), /3BBB/)
  const d = splitLegend(
    'Figure 4. Receptor. a Overview of both structures. Ribbon views of HP I (b) and HP II (c).'
  )
  assert.match(d.sections.get('c'), /HP II/)
})
test('a wide gutter between upright views splits the box, a connected silhouette stays whole', () => {
  const width = 400,
    height = 400,
    data = new Uint8ClampedArray(width * height * 4)
  const regions = [{ rect: [50, 50, 300, 245] }]
  const fill = (a, b) => {
    for (let y = 50; y < 295; y++) for (let x = a; x < b; x++) data[4 * (y * width + x)] = 230
  }
  fill(65, 171)
  fill(228, 340)
  const pair = separateViews({ data, width, height }, regions)
  assert.equal(pair.length, 2)
  assert.equal(pair[0].rect[2] + pair[1].rect[2], 300)
  fill(171, 228)
  assert.equal(separateViews({ data, width, height }, regions).length, 1)
})
