import test from 'node:test'
import assert from 'node:assert/strict'
import { primaryDOI } from '../src/paper-primary.js'
import { figureContextMap, depositionLabels, planFigureViews } from '../src/paper-focus.js'
import { densityOverlap, foreground } from '../src/paper-visual.js'
import {
  observations,
  clearLibrary,
  forgetPanel,
  localPaper,
  rememberPanel,
  storeImageRows
} from '../src/paper-library.js'

const sha = 'b'.repeat(64),
  doi = '10.9999/abc.2020321',
  id = '1ABC'
const textPage = (text, number = 1) => ({ number, items: [{ text, x: 20, y: 40 }] })
const primary = { doi, ids: [id] }
const photo = () => ({
  rect: [100, 170, 200, 130],
  rec: { width: 1000, height: 1400, number: 1, labels: [] },
  match: {
    figure: '4',
    fullCaption: 'Structure of the dimer.',
    choices: [],
    deposits: [id],
    captionIds: []
  }
})
const outcome = { visualFit: 0.82, aligned: true, failed: [], title: 'protein dimer' }
test('a split DOI and embedded identifier agree, conflicting metadata suppresses lookup', () => {
  const page = textPage('DOI 10 . 9999 /abc. 2020321 | Published')
  assert.equal(primaryDOI(page), doi)
  assert.equal(primaryDOI(page, { get: () => 'doi:10.9999/elsewhere' }), '')
  assert.equal(primaryDOI(textPage('none'), { get: () => doi }), doi)
  assert.equal(primaryDOI(textPage('none'), { get: () => doi + ' with private text' }), '')
})
test('a printed suffix labels the preceding structure even when the article deposited its neighbor', () => {
  const p = photo()
  Object.assign(p.match, {
    mark: 'b',
    figure: '2b',
    choices: [{ id }, { id: '2DEF' }],
    captionIds: [id, '2DEF'],
    fullCaption: 'Surface of E1 (PDB: 1ABC) (A) and E2 (PDB: 2DEF) (B).'
  })
  planFigureViews([p], figureContextMap([], primary))
  assert.equal(p.suggestion.id, '2DEF')
  assert.equal(p.focus.comparison, true)
  assert.equal(rememberPanel(sha, p, id, outcome), false)
})
test('a subcaption requires a matching page glyph, and a numbered next-page legend can be recovered', () => {
  const p = photo()
  p.rec.labels = [{ text: 'b', x: 91, y: 168, w: 11, h: 16 }]
  p.match.fullCaption =
    'Figure 4. Overall structure. A, Example (PDB: 1ABC). B, Other domain (PDB: 2DEF).'
  planFigureViews([p], figureContextMap([], { doi, ids: [id, '2DEF'] }))
  assert.equal(p.match.figure, '4b')
  assert.equal(p.suggestion.id, '2DEF')
  const q = photo()
  q.match.fullCaption = 'Fig. 4 (See legend on next page.)'
  planFigureViews(
    [q],
    figureContextMap([textPage('Fig. 4. Structural overview of the complex.', 2)], primary)
  )
  assert.equal(q.match.recovered, true)
  assert.equal(q.suggestion.id, id)
})
test('do not send an inferred DOI or accept an arbitrary first five from a long tied list', () => {
  const records = depositionLabels([
    textPage('Models (TOP, PDB: 1ABC; BASE, PDB: 2DEF) were deposited.')
  ])
  assert.equal(records.secondary, true)
  assert.deepEqual(records.ids, [id, '2DEF'])
  assert.equal(depositionLabels([textPage('Examples (TOP, PDB: 1ABC; BASE, PDB: 2DEF).')]), undefined)
  const p = photo()
  p.compareIds = [id, '2DEF']
  planFigureViews([p], figureContextMap([], { doi, ids: [id, '2DEF', '3GHI', '4JKL', '5MNO', '6PQR'] }))
  assert.equal(p.compareIds, undefined)
  assert.equal(p.focus.truncated, true)
})
test('multiscale density compares registered shapes and ignores empty images', () => {
  const mask = new Int8Array(112 * 112).fill(-1),
    render = new Uint8Array(mask.length)
  for (let y = 10; y < 20; y++)
    for (let x = 21; x < 33; x++) {
      mask[y * 112 + x] = 0
      render[y * 112 + x] = 1
    }
  assert.ok(densityOverlap(mask, render) > 0.9999)
  assert.equal(densityOverlap(mask, render.reverse()), 0)
  assert.equal(foreground(null), null)
})
function storage(t) {
  const state = new Map()
  const initial = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => state.get(k),
      setItem: (k, v) => state.set(k, v),
      removeItem: (k) => state.delete(k)
    }
  })
  t.after(() => {
    if (initial) Object.defineProperty(globalThis, 'localStorage', initial)
    else delete globalThis.localStorage
  })
  return state
}
test('store only scoped metadata, reuse exact bytes once and remove a corrected box', (t) => {
  const state = storage(t)
  const p = photo()
  planFigureViews([p], figureContextMap([], primary))
  assert.equal(rememberPanel(sha, p, id, outcome), true)
  assert.equal(rememberPanel(sha, p, id, outcome), true)
  assert.equal(localPaper(sha).views.length, 1)
  assert.equal(localPaper('a'.repeat(64)), undefined)
  assert.deepEqual(Object.keys(observations()[0]).sort(), [
    'doi',
    'figure',
    'fit',
    'ids',
    'page',
    'reason',
    'rect',
    'sha',
    'time'
  ])
  assert.ok(!JSON.stringify([...state]).includes('dimer'))
  const record = observations()[0]
  storeImageRows('a'.repeat(64), [record])
  assert.equal(localPaper('a'.repeat(64)), undefined)
  forgetPanel(sha, p)
  assert.equal(observations().length, 0)
  storeImageRows(sha, [{ ...record, rect: [0.5, 0, 0.8, 0.8] }])
  assert.equal(observations().length, 0)
  state.set('untouched', '{}')
  clearLibrary()
  assert.equal(state.size, 1)
})
test('skip manual, conflicting, incomplete or weak matches and survive unavailable storage', (t) => {
  storage(t)
  const p = photo()
  planFigureViews([p], figureContextMap([], primary))
  for (const bad of [
    { visualFit: 0.32 },
    { aligned: false },
    { failed: ['2DEF'] },
    { prediction: 'predicted' }
  ])
    assert.equal(rememberPanel(sha, p, id, { ...outcome, ...bad }), false)
  for (const bad of [
    { corrected: true },
    { manual: true },
    { atlas: doi },
    { overlay: ['2DEF'] },
    { match: { ...p.match, captionIds: ['2DEF'] } },
    { focus: { ...p.focus, truncated: true } }
  ])
    assert.equal(rememberPanel(sha, { ...p, ...bad }, id, outcome), false)
  assert.deepEqual(observations(), [])
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw Error('disabled')
    }
  })
  assert.equal(rememberPanel(sha, p, id, outcome), false)
  assert.deepEqual(observations(), [])
})
