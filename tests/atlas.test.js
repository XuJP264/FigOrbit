import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  findArticle,
  canonicalDOI,
  identifyPDF,
  coverArticle,
  catalog,
  indexedPanels,
  webFigure
} from '../src/atlas.js'
const doi = '10.1038/s41467-019-10507-3'
const known = findArticle(doi)
test('DOI variants resolve only the same paper', async () => {
  for (const query of [
    ' DOI: ' + doi.toUpperCase() + '. ',
    'https://doi.org/' + doi + '?utm_source=abc',
    'https://dx.doi.org/' + encodeURIComponent(doi)
  ])
    assert.equal(findArticle(query), known)
  for (const query of ['evil/' + doi, 'doi:' + doi + ' broken', 'https://example.com/' + doi, '%XX'])
    assert.equal(canonicalDOI(query), '')
  const cover = (...items) => coverArticle({ items: items.map((text) => ({ text })) })
  assert.equal(cover(doi, 'A paper that only cites this work'), undefined)
  assert.equal(cover(known.title, doi), known)
  assert.equal(cover(known.title, doi, catalog.papers[0].doi, catalog.papers[0].title), undefined)
  assert.equal(await identifyPDF(new Uint8Array([1, 2, 3])), undefined)
  if (process.env.FIGORBIT_PDF)
    assert.equal(await identifyPDF(readFileSync(process.env.FIGORBIT_PDF)), known)
})
test('unverified layouts reject conflicts and reused labels', () => {
  const rec = {
    panels: [
      { id: '', match: { figure: '1c', fullCaption: true } },
      { id: '', match: { figure: '7b', fullCaption: true, captionIds: ['6E9F'] } }
    ]
  }
  const original = structuredClone(rec)
  indexedPanels(rec, null, known, false)
  assert.deepEqual(rec, original)
  assert.equal(webFigure(null, { doi: '10.1234/unlisted', caption: 'Fig. 1' }), undefined)
  assert.equal(webFigure(null, { doi, caption: 'no figure number' }), undefined)
})
test('catalog keys, box geometry and model provenance are consistent', () => {
  const { papers, counts } = catalog
  assert.equal(papers.length, counts.papers)
  assert.equal(new Set(papers.map((p) => p.sha)).size, papers.length)
  const ids = new Set()
  let n = 0,
    w = 0
  for (const p of papers) {
    assert.equal(findArticle(p.doi), p)
    assert.match(p.sha, /^[a-f0-9]{64}$/)
    const source = JSON.parse(
      readFileSync(new URL('../benchmark/' + p.source + '.json', import.meta.url))
    )
    const doc = source.find((d) => d.sha256 === p.sha)
    assert.equal(doc.doi.trim().toLowerCase(), p.doi)
    for (const v of p.views) {
      n++
      const sourceView = (doc.targets ?? doc.views ?? doc.all)[v.ref]
      assert.deepEqual(v.ids, sourceView.overlay || [sourceView.id])
      assert.deepEqual(v.rect, sourceView.rect)
      assert.ok(v.page === sourceView.page && v.page > 0 && v.page <= p.pages)
      for (const id of v.ids) ids.add(id)
      if (v.web) {
        w++
        const [aspect, hash, x, y, b, h] = v.web
        assert.ok(
          aspect > 0 && x >= 0 && y >= 0 && b > 0 && h > 0 && x + b <= 1.00001 && y + h <= 1.00001
        )
        assert.match(hash, /^[0-9a-f]{16}$/)
      }
    }
  }
  assert.equal(n, counts.views)
  assert.equal(w, counts.web)
  assert.equal(ids.size, counts.pdb + counts.predicted)
})
