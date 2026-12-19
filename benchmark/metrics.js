import { angle } from '../src/match.js'
export const threshold = 15
export function overlap([x, y, w, h], [a, b, c, d]) {
  const common =
    Math.max(0, Math.min(x + w, a + c) - Math.max(x, a)) *
    Math.max(0, Math.min(y + h, b + d) - Math.max(y, b))
  return common / (w * h + c * d - common)
}

// Maximum cardinality under the IoU cutoff. No proposal can be credited twice.
export function pairPanels(views, panels) {
  const edges = views.map(({ rect }) =>
    panels
      .map((p, j) => ({ j, iou: overlap(p.rect, rect) }))
      .filter((p) => p.iou >= 0.5)
      .sort((a, b) => b.iou - a.iou)
  )
  const owners = new Map(),
    matches = views.map(() => null)
  function assign(i, seen) {
    for (const edge of edges[i]) {
      if (seen.has(edge.j)) continue
      seen.add(edge.j)
      if (!owners.has(edge.j) || assign(owners.get(edge.j), seen)) {
        owners.set(edge.j, i)
        matches[i] = edge
        return true
      }
    }
    return false
  }
  views.forEach((_, i) => assign(i, new Set()))
  return matches
}

// Haar-distributed independent rotations have CDF (theta - sin(theta)) / pi.
// This is a reference for this weak scalar test, never a significance test.
export function chance(reference) {
  const cdf = (deg) => {
    const a = (Math.max(0, Math.min(180, deg)) * Math.PI) / 180
    return (a - Math.sin(a)) / Math.PI
  }
  return cdf(reference + threshold) - cdf(reference - threshold)
}

export function evaluatePair(views, [a, b, reference]) {
  const A = views[a],
    B = views[b]
  if (!!A.density !== !!B.density) throw Error('Mixed density/model pair')
  const pair = { a, b, reference, density: !!A.density, expected: chance(reference) }
  if (!A.poses.length || !B.poses.length) return { ...pair, predicted: null, error: null, oracle: null }
  const predicted = angle(A.poses[0].r, B.poses[0].r)
  const errors = A.poses.flatMap((p) => B.poses.map((q) => Math.abs(angle(p.r, q.r) - reference)))
  return { ...pair, predicted, error: errors[0], oracle: Math.min(...errors) }
}
export function summary(pairs) {
  const errors = pairs
      .map((p) => p.error)
      .filter(Number.isFinite)
      .sort((a, b) => a - b),
    n = errors.length
  return {
    total: pairs.length,
    missing: pairs.length - n,
    within: errors.filter((e) => e <= threshold).length,
    median: n ? (errors[Math.floor((n - 1) / 2)] + errors[Math.floor(n / 2)]) / 2 : null,
    oracleWithin: pairs.filter((p) => p.oracle != null && p.oracle <= threshold).length,
    expectedCount: pairs.reduce((sum, p) => sum + p.expected, 0)
  }
}
export function summarize(papers) {
  const views = papers.flatMap((p) => p.views),
    pairs = papers.flatMap((p) => p.pairs)
  return {
    papers: papers.length,
    controls: papers.filter((p) => p.control).length,
    controlsWithPoses: papers.filter((p) => p.control?.poses.length).length,
    views: views.length,
    modelViews: views.filter((v) => !v.density).length,
    located: views.filter((v) => v.match).length,
    modelLocated: views.filter((v) => !v.density && v.match).length,
    proposed: papers.reduce((n, p) => n + p.panels.length, 0),
    recordHit: papers.filter((p) => p.records.some((e) => e.id === p.pdb)).length,
    uniqueRecord: papers.filter(
      (p) => new Set(p.records.map((e) => e.id)).size === 1 && p.records[0].id === p.pdb
    ).length,
    withID: papers.filter((p) => p.ids.includes(p.pdb)).length,
    uniqueCorrect: papers.filter((p) => p.ids.length === 1 && p.ids.includes(p.pdb)).length,
    uniqueWrong: papers.filter((p) => p.ids.length === 1 && !p.ids.includes(p.pdb)).length,
    ambiguous: papers.filter((p) => p.ids.length > 1).length,
    empty: papers.filter((p) => !p.ids.length).length,
    model: summary(pairs.filter((p) => !p.density)),
    density: summary(pairs.filter((p) => p.density)),
    all: summary(pairs),
    byReference: Object.fromEntries(
      [...new Set(pairs.map((p) => p.reference))]
        .sort((a, b) => a - b)
        .map((r) => [r, summary(pairs.filter((p) => p.reference === r && !p.density))])
    )
  }
}
