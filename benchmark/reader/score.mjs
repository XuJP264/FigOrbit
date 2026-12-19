// Match boxes before comparing IDs. Keep abstentions, missing detections,
// and non-unique references in separate counts.
import { pairPanels } from '../metrics.js'
import { dirname } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

export function evaluateViews(targets, boxes) {
  const results = targets.map((t) => ({
    page: t.page,
    reference: t.id,
    found: false,
    id: '',
    overlap: 0
  }))
  for (const page of new Set(targets.map((t) => t.page))) {
    const indices = targets.flatMap((t, i) => (t.page === page ? [i] : []))
    const candidates = boxes.filter((b) => b.page === page)
    pairPanels(
      indices.map((i) => targets[i]),
      candidates
    ).forEach((edge, k) => {
      if (!edge) return
      const r = results[indices[k]]
      r.found = true
      r.overlap = +edge.iou.toFixed(4)
      r.id = candidates[edge.j].id
      r.reason = candidates[edge.j].reason || candidates[edge.j].source || ''
    })
  }
  return results
}

export function tally(results) {
  const verified = results.filter((r) => r.reference)
  const labeled = verified.filter((r) => r.id)
  const correct = labeled.filter((r) => r.reference === r.id).length
  const unknown = results.length - verified.length
  const unsupported = results.filter((r) => r.id && !r.reference).length
  const assigned = labeled.length + unsupported
  return {
    total: results.length,
    known: verified.length,
    unknown,
    found: results.filter((r) => r.found).length,
    foundKnown: verified.filter((r) => r.found).length,
    assigned,
    correct,
    wrong: labeled.length - correct,
    unsupported,
    coverage: rate(assigned, results.length),
    verifiedCoverage: rate(labeled.length, verified.length),
    identifiablePrecision: rate(correct, labeled.length),
    confirmedOfAllLinks: rate(correct, assigned),
    endToEnd: rate(correct, verified.length)
  }
}
function rate(n, d) {
  return d ? +((100 * n) / d).toFixed(1) : null
}

// Nonparametric pairs bootstrap. Sample articles, keeping the repeated
// viewpoints of a given article together. Blank replicates do not count.
export function interval(rows, key) {
  let seed = 3401
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const reps = []
  for (let k = 0; k < 5000; k++) {
    const r = tally(rows.flatMap(() => rows[Math.floor(random() * rows.length)]))[key]
    if (r != null) reps.push(r)
  }
  reps.sort((a, b) => a - b)
  // A point mass at 100% after a handful of assignments says nothing
  // about the chance of future errors. Suppress degenerate intervals.
  return reps.length && reps[0] !== reps.at(-1)
    ? {
        low: reps[Math.floor(reps.length * 0.025)],
        high: reps[Math.floor(reps.length * 0.975)],
        valid: reps.length
      }
    : null
}

export function compare(papers, predictions, field = 'targets') {
  const rows = papers.map((p) => {
    const doc = predictions.papers.find((d) => d.file === p.file)
    assert(
      doc && doc.sha256 === p.sha256 && doc.pages === p.pages,
      'Unexpected or missing PDF ' + p.file
    )
    const views = evaluateViews(p[field], doc.boxes)
    return { file: p.file, views }
  })
  const byPaper = rows.map((r) => ({ file: r.file, ...tally(r.views) }))
  const evaluable = byPaper.filter((b) => b.known)
  const labelCount = byPaper.filter((b) => b.correct > 0).length
  const grouped = rows.map((r) => r.views)
  return {
    papers: rows.length,
    papersWithLabels: evaluable.length,
    papersWithHit: labelCount,
    ...tally(grouped.flat()),
    bounds: {
      endToEnd: interval(grouped, 'endToEnd'),
      confirmedOfAllLinks: interval(grouped, 'confirmedOfAllLinks')
    },
    byPaper,
    rows
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base, current, out, detail] = process.argv.slice(2)
  const load = (f) => JSON.parse(readFileSync(f, 'utf8'))
  const old = load(base),
    now = load(current),
    frozen = load('benchmark/reader/first-pass.json'),
    second = load('benchmark/reader/second-pass.json'),
    data = load('benchmark/reader/references.json')
  const result = {
    baseline: old.reader,
    current: now.reader,
    firstPass: frozen.reader,
    secondPass: second.reader,
    groups: {}
  }
  const report = { groups: [] }
  const dev = data.filter((p) => p.group === 'dev')
  const ext = data.filter((p) => p.group !== 'dev')
  const hold = ext.filter((p) => p.group === 'C'),
    rep = ext.filter((p) => p.group === 'D'),
    final = ext.filter((p) => ['E', 'F'].includes(p.group)),
    ab = ext.filter((p) => ['A', 'B'].includes(p.group))
  function evaluate(key, papers, field, name, description, reader = now) {
    const { rows: before, ...baseline } = compare(papers, old, field)
    const { rows: after, ...latest } = compare(papers, reader, field)
    result.groups[key] = { baseline, latest, reader: reader.reader }
    if (name)
      report.groups.push({
        key,
        name,
        version: reader === frozen ? '首轮' : reader === second ? '二轮' : '新版',
        description,
        papers: papers.map((p, i) => ({
          title: p.title,
          doi: p.doi,
          pages: p.pages,
          rows: p[field].map((t, j) => ({
            ...t,
            kind: t.kind || 'target',
            before: before[i].views[j],
            after: after[i].views[j]
          }))
        }))
      })
    console.log(
      key,
      latest.total,
      latest.known,
      'views with verified link',
      baseline.correct,
      '->',
      latest.correct,
      'unresolved links',
      latest.unsupported,
      'wrong',
      latest.wrong
    )
  }
  const fixed = dev.map((p) => ({ ...p, fixed: p.all.filter((b) => !b.supplemental) }))
  evaluate(
    'final',
    final,
    'targets',
    '最终盲测 · 预选图',
    '保留漏检和待确认。取 8 篇晶体学论文与 6 篇 eLife 论文，每篇按阅读顺序预选最多 4 个完整视图。仅有 5 次自动关联，样本过少，无法推断总体准确率。'
  )
  evaluate(
    'finalBoxes',
    final,
    'all',
    '最终盲测 · 检出框',
    '含局部和密度图。13 次自动关联中 10 个正确、1 个错误、2 个无法核实。标注时隐藏了预测编号。这里无法衡量漏检。'
  )
  for (const g of ['E', 'F']) {
    const papers = final.filter((p) => p.group === g)
    evaluate(g, papers, 'targets')
    evaluate(g + 'boxes', papers, 'all')
  }
  evaluate(
    'D',
    rep,
    'targets',
    '二轮盲测 · 预选图',
    '首轮修复后，在 8 篇新论文上测试。两处自动关联均来自同一个立体图，均引用了对照蛋白的编号。',
    second
  )
  evaluate(
    'Dboxes',
    rep,
    'all',
    '二轮盲测 · 检出框',
    '保留修正蛋白别名和链名识别之前的结果。点击下方「编号不符」查看具体记录。',
    second
  )
  evaluate(
    'repeatD',
    rep,
    'all',
    '二轮修复后 · 检出框',
    '回测。此组用于修正跨图蛋白别名和区分链名与子图标签。'
  )
  evaluate('repeatTargetsD', rep, 'targets')
  evaluate(
    'C',
    hold,
    'targets',
    '首轮盲测 · 预选图',
    '首轮盲测的原始记录，使用修复跨图串号之前的构建。先按阅读顺序选图，漏检也计入。',
    frozen
  )
  evaluate(
    'blindBoxes',
    hold,
    'all',
    '首轮盲测 · 检出框',
    '保留跨图修复前的原始记录。3 个误配均出自同一篇论文的图 4，阅读器把主蛋白的编号沿用到了其他蛋白。',
    frozen
  )
  evaluate(
    'repeatC',
    hold,
    'all',
    '首轮修复后 · 检出框',
    '使用修复后的阅读器在首轮盲测的 10 篇论文上回测。这批结果已用于调参。'
  )
  evaluate('repeatTargetsC', hold, 'targets')
  evaluate(
    'original',
    fixed,
    'fixed',
    '原有 162 框',
    '固定第一版扫描得到的 162 个区域，逐个比较相同位置的编号。此组用于开发，未加入后来检出的区域。'
  )
  evaluate(
    'review',
    fixed
      .map((p) => ({ ...p, fixed: p.fixed.filter((b) => !b.previous) }))
      .filter((p) => p.fixed.length),
    'fixed',
    '原待确认 103 框',
    '旧版留空的 103 个区域中，27 个没有唯一参考。新版找回 34 个，余下可识别的 42 个里，有 19 个涉及多个构象、10 个涉及多个存档。'
  )
  evaluate(
    'AB',
    ab,
    'targets',
    '新增 17 篇 · 预选图',
    '按各组规则预选完整视图。看过首轮结果后修正了类别和图注解析，本组是回测。'
  )
  evaluate(
    'external',
    ab,
    'all',
    '新增 17 篇 · 所有检出框',
    '回测。逐框复核新增论文的检测结果，包含局部图、对照图和有配套原子模型的密度图。'
  )
  evaluate(
    'development',
    dev,
    'all',
    '开发集 · 新旧检出框',
    '开发集含原来的 162 个区域和新增区域，只核对检出框。密度图的编号代表论文给出的配套原子模型。'
  )
  for (const g of ['A', 'B'])
    evaluate(
      g,
      ab.filter((p) => p.group === g),
      'targets'
    )
  evaluate('allNew', ext, 'targets')
  evaluate('allNewBoxes', ext, 'all')
  writeFileSync(out, JSON.stringify(result, null, 2) + '\n')
  if (detail) {
    mkdirSync(dirname(detail), { recursive: true })
    writeFileSync(detail, JSON.stringify(report) + '\n')
  }
}
