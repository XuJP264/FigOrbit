// Replay only the archived candidates. One assignment is shared across all
// edges in a connected component, even when their best pairwise choices differ.
import { readFileSync } from 'node:fs'
import { rankJoint } from '../src/joint.js'
import { chance, summary, threshold } from './metrics.js'

const data = JSON.parse(readFileSync(new URL('./results.json', import.meta.url), 'utf8'))
const note =
  '联合排序使用了标注角度。残差仅衡量与输入约束的一致性，无法验证绝对朝向或旋转轴。共用视图的角度对并非独立样本。'
if (data.threshold !== threshold) throw Error('评测数据与当前角度阈值不一致。')

function* components(pairs) {
  const neighbors = new Map()
  for (const { a, b } of pairs) {
    for (const i of [a, b]) if (!neighbors.has(i)) neighbors.set(i, [])
    neighbors.get(a).push(b)
    neighbors.get(b).push(a)
  }
  const seen = new Set()
  for (const root of neighbors.keys()) {
    if (seen.has(root)) continue
    const nodes = new Set([root])
    // Set iteration also visits nodes added during traversal.
    for (const i of nodes) {
      seen.add(i)
      for (const j of neighbors.get(i)) nodes.add(j)
    }
    yield { nodes: [...nodes].sort((a, b) => a - b), edges: pairs.filter((p) => nodes.has(p.a)) }
  }
}

function replay(paper, density) {
  const pairs = paper.pairs.filter((p) => p.density === density)
  const groups = []
  for (const { nodes, edges } of components(pairs)) {
    const views = nodes.map((i) => paper.views[i])
    if (views.some((v) => !!v.density !== density)) throw Error('视图类别不一致 ' + paper.pdb)
    const constraints = edges.map(({ a, b, reference }) => [
      nodes.indexOf(a),
      nodes.indexOf(b),
      reference
    ])
    const { solutions, warning } = rankJoint(views, constraints)
    const best = solutions[0]
    groups.push({
      pdb: paper.pdb,
      doi: paper.doi,
      figure: paper.figure,
      density,
      warning,
      views: nodes.map((index, i) => ({
        index,
        name: views[i].name,
        poseIndex: best?.indices[i] ?? null
      })),
      pairs: edges.map(({ a, b, reference, predicted, error }, i) => ({
        a,
        b,
        reference,
        before: { predicted, error },
        after: { predicted: best?.angles[i] ?? null, error: best?.errors[i] ?? null }
      }))
    })
  }
  return groups
}

function aggregate(groups) {
  const views = groups.flatMap((g) => g.views)
  const pairs = groups.flatMap((g) => g.pairs)
  function stats(phase) {
    const { total, missing, within, median } = summary(
      pairs.map((p) => ({ ...p[phase], expected: chance(p.reference) }))
    )
    return { total, missing, within, median }
  }
  return {
    papers: new Set(groups.map((g) => g.doi)).size,
    components: groups.length,
    warnings: groups.filter((g) => g.warning).length,
    views: views.length,
    changed: views.filter((v) => v.poseIndex > 0).length,
    before: stats('before'),
    after: stats('after')
  }
}

const model = data.papers.flatMap((p) => replay(p, false))
const density = data.papers.flatMap((p) => replay(p, true))
const groups = [...model, ...density]
const stats = { model: aggregate(model), density: aggregate(density), all: aggregate(groups) }
if (process.argv.includes('--json')) {
  console.log(
    JSON.stringify(
      { note, threshold, indexing: '0-based view and pose indices', stats, groups },
      null,
      2
    )
  )
} else {
  const format = (x) => (Number.isFinite(x) ? x.toFixed(2) + '°' : '—')
  console.log(note)
  console.log('类别\t视图\t更换候选\t警告/组数\t≤' + threshold + '° 前→后\t中位残差 前→后')
  for (const [label, { views, changed, components, warnings, before, after }] of [
    ['模型', stats.model],
    ['密度', stats.density],
    ['合计', stats.all]
  ]) {
    console.log(
      [
        label,
        views,
        changed,
        warnings + '/' + components,
        before.within + '/' + before.total + '→' + after.within + '/' + after.total,
        format(before.median) + '→' + format(after.median)
      ].join('\t')
    )
  }
  console.log('\nPDB  类别  视图对  标注  转角 前→后  残差 前→后  候选序号（从 1 开始）')
  for (const group of groups) {
    const byId = new Map(group.views.map((v) => [v.index, v]))
    const number = (i) => (byId.get(i).poseIndex == null ? '—' : byId.get(i).poseIndex + 1)
    for (const { a, b, reference, before, after } of group.pairs) {
      console.log(
        [
          group.pdb,
          group.density ? '密度' : '模型',
          byId.get(a).name + ' / ' + byId.get(b).name,
          reference + '°',
          format(before.predicted) + '→' + format(after.predicted),
          format(before.error) + '→' + format(after.error),
          number(a) + ' / ' + number(b)
        ].join('  ')
      )
    }
  }
}
