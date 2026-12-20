import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { pairPanels } from '../metrics.js'
import { digest } from '../data.js'
const dir = 'benchmark/context/'
const load = (name) => JSON.parse(readFileSync(dir + name + '.json'))
const history = [
  'reader/references',
  'vision/targets',
  'alphafold/refs',
  'alphafold/fresh',
  'alphafold/final'
].flatMap((s) => load('../' + s))
const refs = load('refs'),
  confirm = load('confirm')
assert.equal(
  digest(readFileSync(dir + 'confirm.json')),
  '6ea7424d59de6dcdce1d4d6845ab1002ed1de7b937b08862fe7fe2aadd656790'
)
const released = 'b51d6437e2b3a85b4fc41bc02c2126c5065bb2d39df089f1d236812991bf7a11'
for (const field of ['doi', 'sha256']) {
  const used = new Set(history.map((x) => x[field].toLowerCase()))
  for (const ref of [...refs, ...confirm]) {
    const val = ref[field].toLowerCase()
    assert(!used.has(val), val)
    used.add(val)
  }
}
assert.equal(
  digest(readFileSync(dir + 'refs.json')),
  '45a88602f8780d79450e4fde1c360582c1c0fc57554870907d758cab345524f0'
)
const version = '3ba7f442f17062afa6e09270b46956102b06e64f1ecd4f52a706334f78fdeb3c'
function score(data, scan, opened, expected) {
  assert.equal(scan.html, expected)
  assert.deepEqual(
    data.map((r) => r.key),
    scan.papers.map((r) => r.key)
  )
  const rows = [],
    outside = []
  let boxes = 0,
    assigned = 0,
    loaded = 0
  const checked = new Set()
  for (const [i, { key, views, pages }] of data.entries()) {
    const spots = scan.papers[i].boxes.map((b, index) => {
      assert(b.page > 0 && b.page <= pages)
      boxes++
      if (!b.id) return { ...b, index }
      assigned++
      const hit = opened.find((row) => row.key === key && row.i === index)
      if (b.id.startsWith('AF-')) {
        assert(hit, 'missing click ' + key + ' #' + index)
        assert.equal(hit.id, b.id)
        checked.add(hit)
      }
      if (hit?.ready) loaded++
      return { ...b, index, ready: hit?.ready === true }
    })
    const paired = new Set()
    for (const page of new Set(views.map((v) => v.page))) {
      const targets = views.filter((v) => v.page === page),
        pageBoxes = spots.filter((b) => b.page === page)
      const matches = pairPanels(targets, pageBoxes)
      for (const [j, v] of targets.entries()) {
        const edge = matches[j],
          b = edge && pageBoxes[edge.j]
        if (b) paired.add(b.index)
        const candidate = b?.id === v.id || !!b?.candidates?.includes(v.id)
        const status = !b
          ? 'miss'
          : !b.id
            ? candidate
              ? 'review'
              : 'absent'
            : b.id !== v.id
              ? 'wrong'
              : b.ready
                ? 'success'
                : 'failed'
        rows.push({
          key,
          page,
          figure: v.figure,
          kind: v.kind,
          target: v.id,
          box: b?.index ?? null,
          iou: edge ? +edge.iou.toFixed(3) : null,
          candidate,
          id: b?.id || '',
          status
        })
      }
    }
    for (const b of spots)
      if (b.id && !paired.has(b.index)) outside.push({ key, page: b.page, box: b.index, id: b.id })
  }
  assert.equal(checked.size, opened.length)
  const counts = Object.fromEntries(
    ['miss', 'absent', 'review', 'wrong', 'failed', 'success'].map((s) => [
      s,
      rows.filter((r) => r.status === s).length
    ])
  )
  const stats = {
    papers: data.length,
    pages: data.reduce((n, p) => n + p.pages, 0),
    eligible: data.filter((r) => r.views.length).length,
    views: rows.length,
    boxes,
    assigned,
    loaded,
    outside: outside.length,
    detected: rows.length - counts.miss,
    candidates: rows.filter((r) => r.candidate).length,
    linked: rows.filter((r) => r.id).length,
    papersHit: new Set(rows.filter((r) => r.status === 'success').map((r) => r.key)).size,
    ...counts
  }
  return { stats, rows, outside }
}
const previous = load('../alphafold/final-current'),
  previousOpen = load('../alphafold/opened')
const oldRefs = load('../alphafold/final')
const run = (data, name, expected = released) => score(data, load(name), load(name + '-open'), expected)
const report = {
  blind: run(confirm, 'confirm-new'),
  control: run(confirm, 'confirm-old', previous.html),
  previous: run(oldRefs, 'previous'),
  revised: run(refs, 'revised'),
  old: score(
    oldRefs,
    previous,
    previousOpen.filter((r) => oldRefs.some((p) => p.key === r.key)),
    previous.html
  ),
  retest: score(oldRefs, load('retest'), load('retest-open'), version),
  baseline: score(refs, load('baseline'), load('baseline-open'), previous.html),
  current: score(refs, load('current'), load('current-open'), version)
}
writeFileSync(dir + 'results.json', JSON.stringify(report, null, 2) + '\n')
for (const [key, run] of Object.entries(report)) console.log(key, JSON.stringify(run.stats))
