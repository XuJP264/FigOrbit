import test from 'node:test'
import assert from 'node:assert/strict'
import { primaryDOI, searchPrimary, primaryEvidence, applyPrimary } from '../src/paper-primary.js'

const cover = (text) => ({ items: [{ text }] })
const doi = '10.9999/fiction.1122'
const codes = ['1ABC', '2DEF']
const evidence = (title, ids = codes.slice(0, 1)) => primaryEvidence([cover(title)], { ids, doi })
function panel(caption = 'Crystal structure of enzyme ABC42', changes = {}) {
  return {
    id: '',
    match: {
      id: '',
      figure: '4a',
      fullCaption: caption,
      choices: [],
      deposits: [],
      captionIds: [],
      ...changes
    }
  }
}
test('DOI lookup accepts one front-page article DOI and rejects accession links or conflicts', () => {
  assert.equal(
    primaryDOI(cover('DOI: ' + doi.toUpperCase() + ' https://doi.org/10.9999/fiction. 1122')),
    doi
  )
  assert.equal(primaryDOI(cover('https://doi.org/' + doi + ' References DOI: 10.1111/book')), doi)
  assert.equal(primaryDOI(cover('https://doi.org/10.2210/pdb7br9/pdb')), '')
  assert.equal(primaryDOI(cover('DOI: ' + doi + ' DOI: 10.2222/another')), '')
  assert.equal(primaryDOI(cover('no identifier')), '')
})
test('RCSB search queries only DOI and accepts complete, experimental results', async () => {
  const signal = new AbortController().signal
  let calls = 0
  function send(body) {
    return async (url, opts) => {
      calls++
      const u = new URL(url),
        q = JSON.parse(u.searchParams.get('json'))
      assert.equal(u.origin, 'https://search.rcsb.org')
      assert.deepEqual(q.query.parameters, {
        attribute: 'rcsb_primary_citation.pdbx_database_id_DOI',
        operator: 'exact_match',
        value: doi
      })
      assert.deepEqual(q.request_options.results_content_type, ['experimental'])
      assert.equal(opts.referrerPolicy, 'no-referrer')
      assert.equal(opts.credentials, 'omit')
      return Response.json(body)
    }
  }
  assert.equal((await searchPrimary('bad', signal, send({}))).state, 'unknown')
  assert.equal(calls, 0)
  const result = await searchPrimary(
    doi,
    signal,
    send({ total_count: 2, result_set: [{ identifier: '1abc' }, { identifier: '2DEF' }] })
  )
  assert.deepEqual(result.ids, codes)
  for (const identifier of ['wrong', 'https://not-a-pdb', ''])
    assert.deepEqual(
      (await searchPrimary(doi, signal, send({ total_count: 1, result_set: [{ identifier }] }))).ids,
      []
    )
  assert.equal(
    (await searchPrimary(doi, signal, send({ total_count: 2, result_set: [{ identifier: '1ABC' }] })))
      .state,
    'unavailable'
  )
  assert.equal(
    (await searchPrimary(doi, signal, async () => new Response(null, { status: 204 }))).state,
    'none'
  )
  assert.equal(
    (
      await searchPrimary(doi, signal, async () => {
        throw Error('offline')
      })
    ).state,
    'unavailable'
  )
})
test('one primary entry can replace weak alias evidence only as a preview', () => {
  const data = evidence('Structural analysis of ABC42')
  const p = panel(undefined, { source: '同名图注 · 图 9', id: '2DEF' })
  p.id = '2DEF'
  applyPrimary([p], data)
  assert.equal(p.suggestion.id, '1ABC')
  assert.equal(p.id, '')
  assert.equal(p.match.choices.length, 1)
  assert.ok(p.suggestion.snippet.includes(doi))
})
test('no automatic assignment from DOI alone or in conflict with a caption', () => {
  const data = evidence('Structure of ABC42 protein')
  const panels = [
    panel('Crystal structure of CDE98'),
    panel('Crystal structure of ABC42 compared with CDE98'),
    panel('AlphaFold prediction for ABC42 protein structure'),
    panel(undefined, { direct: true }),
    panel(undefined, { blocked: true }),
    panel(undefined, { captionIds: ['2DEF'] }),
    panel(undefined, { deposits: ['2DEF'] }),
    panel(undefined, { predictions: [{ id: 'AF-P12345-F1' }] })
  ]
  applyPrimary(panels, data)
  assert.ok(panels.every((p) => !p.suggestion))
})
test('multiple entries require a unique named construct in the caption', () => {
  const data = evidence('PDB accession codes 1ABC (ABC42-A) and 2DEF (ABC42-B).', codes)
  const panels = [
    panel('Cryo-EM structure of ABC42-B'),
    panel(),
    panel('Overall structure of ABC42-A and ABC42-B')
  ]
  applyPrimary(panels, data)
  assert.deepEqual(
    panels.map((p) => p.suggestion?.id),
    ['2DEF', undefined, undefined]
  )
})

test('similar DOI prefixes or construct names are not interchangeable', () => {
  assert.equal(primaryDOI(cover('DOI: 10.1234/abc DOI: 10.1234/abc.def')), '')
  const data = evidence('PDB 1ABC (ABC42-A) and 2DEF (ABC42-B).', codes)
  const p = panel('Overall structure of ABC42-AB')
  applyPrimary([p], data)
  assert.equal(p.suggestion, undefined)
})
