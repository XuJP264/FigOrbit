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
