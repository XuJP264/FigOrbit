import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findIds, normalizeId, rankIds } from '../src/pdb.js'

test('PDB accession lists support case variation, line wraps and canonicalisation', () => {
  assert.deepEqual(findIds('PDB codes: 6iv9, 5XWP and 6E9F. PDB ID: 6IV9'), ['6IV9', '5XWP', '6E9F'])
  assert.deepEqual(findIds('accession codes 6IV8 and\n6IV9'), ['6IV8', '6IV9'])
  assert.deepEqual(findIds('PDB编号：6IV9'), ['6IV9'])
  assert.deepEqual(findIds('pdb_00006iv9'), ['6IV9'])
  assert.deepEqual(findIds('Figure 3B. 2019; 1min, 3RNA and 2hrs. 1ABC.'), [])
  assert.equal(normalizeId('6IV9?debug=true'), '')
  assert.equal(normalizeId('PDB_0001A2BC'), 'pdb_0001a2bc')
})
test('local candidates outrank the full text; ties do not select silently', () => {
  const sample = { selected: ['6IV9'], page: ['6E9F', '6IV9', '5XWP'], document: ['6IV8'] }
  assert.equal(rankIds(sample).suggested, '6IV9')
  assert.equal(rankIds({ ...sample, selected: [] }).suggested, '')
  assert.equal(rankIds({ ...sample, selected: [], caption: ['5XWP'] }).suggested, '5XWP')
})
