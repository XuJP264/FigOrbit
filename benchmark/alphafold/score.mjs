import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { pairPanels } from '../metrics.js'
const base = 'benchmark/alphafold/'
const read = (name) => JSON.parse(readFileSync(base + name + '.json'))
const refs = [...read('refs'), ...read('fresh'), ...read('final')]
const logs = read('opened')
const phases = {
  baseline: ['baseline', 'fresh-baseline', 'final-baseline'],
  first: ['initial', 'fresh-first', 'final-current'],
  release: ['current', 'fresh-current', 'final-current']
}
const data = {}
for (const [phase, names] of Object.entries(phases)) {
  const [a, b, c] = names.map(read)
  if (phase !== 'first') assert(a.html === b.html && b.html === c.html)
  data[phase] = [...a.papers, ...b.papers, ...c.papers]
  assert.deepEqual(
    data[phase].map((p) => p.key),
    refs.map((p) => p.key)
  )
}
const history = ['reader/references', 'vision/targets'].flatMap((file) =>
  JSON.parse(readFileSync('benchmark/' + file + '.json'))
)
for (const key of ['doi', 'sha256']) {
  const seen = new Set(history.map((r) => r[key].toLowerCase()))
  for (const r of refs) {
    const value = r[key].toLowerCase()
    assert(!seen.has(value))
    seen.add(value)
  }
}
const papers = refs.map((r, k) => {
  const views = r.views.map(({ page, figure, id, kind }) => ({ page, figure, id, kind }))
  const other = []
  for (const [phase, list] of Object.entries(data)) {
    const boxes = list[k].boxes
    const used = new Set()
    for (const page of new Set(views.map((t) => t.page))) {
      const targets = r.views.filter((t) => t.page === page),
        found = boxes.filter((t) => t.page === page)
      const dest = views.filter((t) => t.page === page)
      pairPanels(targets, found).forEach((edge, i) => {
        if (!edge) return
        const b = found[edge.j]
        used.add(b)
        dest[i][phase] = {
          iou: +edge.iou.toFixed(3),
          id: b.id,
          inList: !!b.candidates?.includes(dest[i].id)
        }
      })
    }
    boxes.forEach((b, i) => {
      if (!b.id) return
      if (phase === 'release') {
        const log = logs.find((t) => t.key === r.key && t.i === i && t.id === b.id)
        assert(log?.ready, 'Verify in browser: ' + r.key + ' #' + i)
      }
      if (!used.has(b)) other.push({ phase, page: b.page, id: b.id })
    })
  }
  return { ...r, views, other }
})
const summary = {}
for (const group of ['development', 'holdout', 'fresh', 'final', 'all']) {
  const subset = papers.filter((p) => group === 'all' || p.group === group)
  const views = subset.flatMap((p) => p.views)
  const n = {
    papers: subset.length,
    pages: subset.reduce((v, p) => v + p.pages, 0),
    labeled: subset.filter((p) => p.views.length).length,
    total: views.length
  }
  for (const phase of Object.keys(data)) {
    const correct = views.filter((t) => t[phase]?.id === t.id).length
    const assigned = views.filter((t) => t[phase]?.id).length
    const extra = subset.flatMap((p) => p.other.filter((x) => x.phase === phase)).length
    n[phase] = {
      found: views.filter((t) => t[phase]).length,
      assigned,
      correct,
      extra,
      hitRate: +((100 * correct) / n.total).toFixed(1),
      inList: views.filter((t) => t[phase]?.inList).length
    }
  }
  summary[group] = n
}
assert.equal(logs.length, summary.all.release.assigned + summary.all.release.extra)
const result = { summary, papers }
writeFileSync(base + 'results.json', JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(summary))
mkdirSync('dist/alphafold-study', { recursive: true })
writeFileSync(
  'dist/alphafold-study/index.html',
  readFileSync(base + 'index.html', 'utf8').replace('<!--data-->', () =>
    JSON.stringify(result).replaceAll('<', '\\u003c')
  )
)
