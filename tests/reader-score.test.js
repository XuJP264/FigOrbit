import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluateViews, interval, tally } from '../benchmark/reader/score.mjs'

test('first match geometry on the same page, then score identity and abstentions', () => {
  const v = (page, id, x = 0) => ({ page, id, rect: [x, 0, 0.25, 0.2] })
  const targets = [v(1, '1DEF'), v(1, '3GHI', 0.4), v(2, '2XYZ'), v(3, ''), v(4, '7TOP')]
  const boxes = [v(1, '3GHI'), v(1, '3GHI', 0.4), v(3, '2XYZ'), v(4, '')]
  const rows = evaluateViews(targets, boxes)
  const r = tally(rows)
  assert.equal(r.found, 4)
  assert.equal(r.foundKnown, 3)
  assert.equal(r.correct, 1)
  assert.equal(r.wrong, 1)
  assert.equal(r.unsupported, 1)
  assert.equal(r.identifiablePrecision, 50)
  assert.equal(r.confirmedOfAllLinks, 33.3)
  assert.equal(r.endToEnd, 25)
  assert.equal(tally(evaluateViews([targets[0], targets[0]], boxes)).found, 1)
  assert.equal(tally([]).endToEnd, null)
  assert.equal(interval([[]], 'endToEnd'), null)
})

test('a tiny perfect sample does not justify a zero-width precision interval', () => {
  assert.equal(interval([[{ reference: '2XYZ', id: '2XYZ', found: true }]], 'confirmedOfAllLinks'), null)
})

test('reader study preserves the same PDFs, hidden-pass readers and one label per detected region', async () => {
  const { readFileSync } = await import('node:fs')
  const load = (key) =>
    JSON.parse(readFileSync(new URL('../benchmark/reader/' + key + '.json', import.meta.url)))
  const refs = load('references')
  const summary = load('results')
  assert.equal(new Set(refs.map((p) => p.doi.toLowerCase())).size, refs.length)
  assert.equal(new Set(refs.map((p) => p.sha256)).size, refs.length)
  const versions = new Map([
    ['first-pass', 'C'],
    ['second-pass', 'D'],
    ['current', ''],
    ['baseline', '']
  ])
  for (const [name, group] of versions) {
    const version = load(name)
    assert.equal(version.reader, summary[name.replace('-p', 'P')])
    const papers = refs.filter((p) => !group || p.group === group)
    assert.equal(version.papers.length, papers.length)
    for (const p of papers) {
      const doc = version.papers.find((v) => v.file === p.file)
      assert.equal(doc.sha256, p.sha256)
      assert.equal(doc.pages, p.pages)
      if (name === 'baseline') continue
      const views = evaluateViews(p.all, doc.boxes)
      assert.equal(views.length, doc.boxes.length)
      assert.ok(
        views.every((v) => v.found && v.overlap > 0.999),
        p.file
      )
    }
  }
  const original = refs
    .filter((p) => p.group === 'dev')
    .flatMap((p) => p.all.filter((t) => !t.supplemental))
  assert.equal(original.length, summary.groups.original.baseline.total)
  assert.equal(original.filter((t) => !t.previous).length, summary.groups.review.latest.total)
})
