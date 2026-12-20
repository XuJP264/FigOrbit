import test from 'node:test'
import assert from 'node:assert/strict'
import { predictionIndex, structureId, predicted, metadata, lookupGene } from '../src/alphafold.js'
const parse = (s, caption, extra = {}) => {
  const p = { number: 1, items: [{ text: s, x: 0, y: 0, w: 1, h: 1 }] }
  return predictionIndex([p])(
    { caption, figure: '1', id: '', choices: [], ...extra },
    p,
    [30, 40, 140, 140]
  )
}
test('archived IDs, canonical UniProt accessions and AF models remain distinct', () => {
  assert.equal(structureId(' 6iv9 '), '6IV9')
  assert.equal(structureId('P69905'), 'AF-P69905-F1')
  assert.equal(structureId('af-a0a024r870-f1'), 'AF-A0A024R870-F1')
  for (const value of [
    'P69905-2',
    'AF-P69905-F2',
    'AF-P69905-2-F1',
    'p69905.cif',
    '../6IV9',
    'INVALID',
    ''
  ])
    assert.equal(structureId(value), '')
  assert.equal(predicted('6IV9'), false)
})
test('unique prediction evidence stays subordinate to PDB evidence', () => {
  const s = 'AlphaFold database AF-P69905-F1',
    c = 'Figure 1. Structure of human hemoglobin.'
  assert.equal(parse(s, c).id, 'AF-P69905-F1')
  assert.equal(parse(s, c, { id: '6IV9' }).id, '6IV9')
  for (const patch of [
    { direct: true },
    { captionIds: ['6IV9'] },
    { deposits: ['6IV9'] },
    { choices: [{ id: '6IV9' }] }
  ])
    assert.equal(parse(s, c, patch).id, '')
  for (const text of [
    'Predicted structure of a mutant',
    'AlphaFold 3 complex model',
    'Structural alignment with a dimer',
    'Protein docking model',
    'Western blot',
    'Sequence alignment'
  ])
    assert.equal(parse(s, text).id, '')
  assert.equal(parse(s + ' and AF-P68871-F1', c).id, '')
  assert.equal(parse('AlphaFold AF-P69905-F2', c).id, '')
  assert.equal(parse('UniProt P69905', 'Structure of hemoglobin (UniProt P69905)').id, 'AF-P69905-F1')
})
test('gene queries need an unambiguous organism and a single symbol', () => {
  const cap = 'Structure of human HBA1'
  assert.deepEqual(parse('human HBA1', cap).gene, { symbol: 'HBA1', tax: 9606 })
  assert.equal(parse('human and mouse', cap).gene, undefined)
  assert.equal(parse('human', cap + ' HBA2').gene, undefined)
})
test('refuse multiple reviewed entries, fragment substitution and off-site coordinate URLs', async (t) => {
  const id = 'AF-P69905-F1'
  const entry = {
    modelEntityId: id,
    uniprotAccession: 'P69905',
    latestVersion: 6,
    cifUrl: 'https://alphafold.ebi.ac.uk/files/' + id + '-model_v6.cif'
  }
  let result = [entry]
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => result }))
  assert.equal((await metadata(id)).url, entry.cifUrl)
  result = [{ ...entry, modelEntityId: 'AF-P69905-2-F1' }, entry]
  assert.equal((await metadata(id)).url, entry.cifUrl)
  result = [entry, { ...entry, modelEntityId: 'AF-P69905-F2' }]
  await assert.rejects(metadata(id))
  for (result of [
    [entry, entry],
    [{ ...entry, isComplex: true }],
    [{ ...entry, cifUrl: 'https://example.org/test' }],
    [{ ...entry, uniprotAccession: 'Q12345' }],
    []
  ])
    await assert.rejects(metadata(id))
  result = { results: [{ primaryAccession: 'P69905', genes: [{ geneName: { value: 'HBA1' } }] }] }
  assert.equal(await lookupGene({ symbol: 'HBA1', tax: 9606 }), id)
  result.results.push(result.results[0])
  assert.equal(await lookupGene({ symbol: 'HBA1', tax: 9606 }), '')
})
test('only complete aligned caption grids assign a prediction to every column', async () => {
  const { predictionRows } = await import('../src/alphafold.js')
  const ids = ['P69905', 'P68871', 'P35579', 'O04379']
  const panels = ids.map((_, i) => ({
    rect: [(i % 2) * 200, Math.floor(i / 2) * 170, 140, 110],
    rec: { number: 2 },
    match: {
      figure: '2',
      choices: [],
      fullCaption:
        'AlphaFold predicted structures (UniProt IDs: P69905 and P68871). (UniProt IDs: P35579 and O04379).'
    }
  }))
  predictionRows(panels.slice(1))
  assert.ok(panels.every((p) => !p.id))
  predictionRows(panels)
  assert.deepEqual(
    panels.map((p) => p.id),
    ids.map(structureId)
  )
})
