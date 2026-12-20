import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import assert from 'node:assert/strict'
import { compare, tally, interval } from '../reader/score.mjs'
import { pairPanels } from '../metrics.js'
const load = (f) => JSON.parse(readFileSync(f))
const root = 'benchmark/vision/'
const [input = root + 'current.json', output = root + 'results.json', detail = 'dist/vision-data.json'] =
  process.argv.slice(2)
const refs = load(root + 'targets.json'),
  extra = load(root + 'review.json')
const base = load(root + 'baseline.json'),
  full = load(input)
const prior = load('benchmark/reader/references.json')
const local = structuredClone(full)
for (const p of local.papers)
  for (const b of p.boxes) {
    b.id = b.local
    b.reason = b.localReason
  }
for (const key of ['sha256', 'doi']) {
  const set = new Set(prior.map((p) => p[key].toLowerCase()))
  for (const p of refs) {
    assert(!set.has(p[key].toLowerCase()), 'Paper repeated: ' + p.file)
    set.add(p[key].toLowerCase())
  }
}
const result = { before: base.reader, current: full.reader, groups: {}, allLinks: {} }
const papers = []
let reviewed = 0
for (const ref of refs) {
  const p = full.papers.find((d) => d.file === ref.file)
  assert(p && p.sha256 === ref.sha256 && ref.pages === p.pages)
  const old = base.papers.find((d) => d.file === p.file)
  const views = ref.targets.map((t) => ({ ...t, target: true }))
  for (const field of ['before', 'after']) {
    const boxes = field === 'before' ? old.boxes : p.boxes
    for (let page = 1; page <= p.pages; page++) {
      const v = views.filter((t) => t.page === page),
        b = boxes.filter((x) => x.page === page)
      pairPanels(v, b).forEach((edge, j) => {
        if (edge) v[j][field] = b[edge.j]
      })
    }
  }
  // The extra review applies to identical geometry only. A genuinely new
  // detector needs its own blind review, never reassign labels by index.
  const mapped = new Set(views.map((t) => t.after).filter(Boolean))
  for (const [i, b] of p.boxes.entries()) {
    if (mapped.has(b) || !b.id) continue
    const t = extra.find((x) => x.k + '.pdf' === ref.file && x.i === i)
    assert(
      t && t.page === b.page && b.rect.every((n, j) => n === t.rect[j]),
      'New review needed at ' + p.file + ' #' + i
    )
    views.push({ ...t, after: b, target: false })
    reviewed++
  }
  papers.push({ file: p.file, group: ref.group, doi: ref.doi, title: ref.title, pages: p.pages, views })
}
assert.equal(reviewed, extra.length)
for (const group of ['all', 'G', 'H']) {
  const sub = refs.filter((r) => group === 'all' || r.group === group)
  const stats = (result.groups[group] = {})
  for (const [name, source] of Object.entries({ baseline: base, local, assisted: full })) {
    const { rows, ...data } = compare(sub, source)
    stats[name] = data
  }
  // Post-hoc diagnostic. Never credit a candidate as an automatic link.
  const located = papers
    .filter((p) => group === 'all' || p.group === group)
    .flatMap((p) => p.views)
    .filter((t) => t.target && t.id && t.after)
  const pending = located.filter((t) => !t.after.id)
  const includesReference = (t) => t.after.projections.some(([id]) => id === t.id)
  const offered = pending.filter((t) => t.after.projections.length)
  stats.diagnostic = {
    inCandidates: located.filter(includesReference).length,
    pending: pending.length,
    offered: offered.length,
    inPending: pending.filter(includesReference).length,
    firstCorrect: offered.filter((t) => t.after.projections[0][0] === t.id).length
  }
}
const all = full.papers.flatMap((p) => p.boxes)
result.scan = {
  pages: refs.reduce((n, r) => n + r.pages, 0),
  regions: all.length,
  withMark: all.filter((b) => b.mark).length,
  matched: all.filter((b) => b.projections.length).length,
  multiple: all.filter((b) => b.projections.length > 1).length,
  projections: all.reduce((n, b) => n + b.projections.length, 0),
  coordinates: Object.keys(full.coordinates).length
}
for (const key of ['local', 'assisted', 'added']) {
  const rows = papers.map((p) =>
    p.views
      .filter((t) =>
        key === 'assisted'
          ? t.after?.id
          : key === 'local'
            ? t.after?.local
            : t.after?.id && !t.after?.local
      )
      .map((t) => ({ reference: t.id, id: t.after.id, found: true }))
  )
  const data = tally(rows.flat())
  assert.equal(
    data.assigned,
    all.filter((b) => (key === 'assisted' ? b.id : key === 'local' ? b.local : b.id && !b.local)).length
  )
  result.allLinks[key] = {
    assigned: data.assigned,
    correct: data.correct,
    wrong: data.wrong,
    unsupported: data.unsupported,
    confirmedOfAllLinks: data.confirmedOfAllLinks,
    identifiablePrecision: data.identifiablePrecision,
    interval: interval(rows, 'confirmedOfAllLinks')
  }
}
mkdirSync(dirname(detail), { recursive: true })
writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
writeFileSync(detail, JSON.stringify({ papers, result }) + '\n')
console.log(result.scan, result.allLinks)
