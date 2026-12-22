import test from 'node:test'
import assert from 'node:assert/strict'
import { assignView, stateMatch, comparisonPartner } from '../src/paper-ai.js'
import { chainPair } from '../src/paper-overlay.js'
import { askPage } from '../scripts/ai-page.mjs'
const records = [
  { id: '1AAA', title: 'enzyme complex with ATP' },
  { id: '2BBB', title: 'enzyme complex with ADP' }
]
test('Ligands must distinguish one deposited structure', () => {
  assert.equal(stateMatch('enzyme complex', records), undefined)
  assert.equal(stateMatch('with ATP and ADP', records), undefined)
  assert.equal(stateMatch('ADP-bound enzyme', records), '2BBB')
  const p = { match: { deposits: ['1AAA', '2BBB'], caption: 'enzyme with ADP' } }
  assignView(p, { ids: ['1AAA'], figure: 'Figure 3 (b)', reason: 'ATP' }, records)
  assert.equal(p.suggestion.id, '2BBB')
  assert.equal(p.ai.figure, '3b')
  assert.ok(!p.ai.reason.includes('ATP'))
})
test('Unknown choices cannot supply a URL or overwrite printed IDs', () => {
  const q = { match: {} }
  assignView(q, { ids: ['4CCC'], figure: '3', reason: 'test' }, records)
  assert.equal(q.suggestion, undefined)
  const p = { id: '1AAA', match: { direct: true, caption: 'PDB 1AAA' } }
  assignView(p, { ids: ['2BBB'], figure: '4', reason: 'test' }, records)
  assert.equal(p.id, '1AAA')
  assert.equal(p.suggestion, undefined)
})
test('Recognize the overlay within a single subcaption only', () => {
  const match = {
    deposits: ['1AAA'],
    fullCaption: '(a) Main ribbon. (b) Superposition of two structures.'
  }
  const p = { match },
    q = { match }
  const view = { ids: ['1AAA', '2BBB'], reason: 'overlay' }
  assignView(p, { ...view, figure: '2a' }, records)
  assignView(q, { ...view, figure: '2b' }, records)
  assert.equal(p.overlay, undefined)
  assert.deepEqual(q.overlay, ['2BBB'])
  assert.equal(comparisonPartner(['PDB entry 2bbb was superimposed.'], records, ['1AAA']), '2BBB')
})
test('Reject unrelated chains', () => {
  const a = { id: 'A', words: new Set('abcdef') },
    b = { id: 'B', words: new Set('ijklmn') }
  assert.equal(chainPair([a], [b]), undefined)
  assert.deepEqual(chainPair([a], [b, { ...a, id: 'C' }]), ['A', 'C'])
})
test('Local service rejects unrecognized IDs before retrieval', async () => {
  await assert.rejects(
    askPage({ ids: ['http://invalid'], context: '', image: 'data:image/jpeg;base64,QQ==' }),
    /Invalid input/
  )
})
test('Browser metadata is verified once per canonical monomer per paper', async () => {
  const { predictionRecords } = await import('../src/paper-ai.js')
  const calls = []
  const get = predictionRecords(async (id) => {
    calls.push(id)
    if (id === 'AF-P01308-F1') return { description: 'Insulin' }
    throw Error('invalid')
  })
  const signal = new AbortController().signal
  const ids = ['1AAA', 'AF-P01308-F1', 'AF-P69905-F1', 'AF-BAD-F1']
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await get(ids, signal), [{ id: 'AF-P01308-F1', title: 'Insulin' }])
  assert.deepEqual(calls, ['AF-P01308-F1', 'AF-P69905-F1'])
})
