import { angle } from './match.js'

// User-supplied angles are soft constraints. Even an arbitrarily bad angle
// cannot outweigh a loss of more than 8% in mean relative visual support.
const width = 256
const tolerance = 15
const weight = 0.08
const failure = (warning) => ({ solutions: [], warning })

function validView(view) {
  return (
    Array.isArray(view?.poses) &&
    view.poses.length > 0 &&
    view.poses.every(
      (pose) =>
        Number.isFinite(pose?.score) &&
        pose.score >= 0 &&
        pose.r?.length === 9 &&
        Array.from(pose.r).every(Number.isFinite)
    ) &&
    view.poses.some((p) => p.score > 0)
  )
}

// Add a new view adjacent to the current partial assignment. Close as many
// edges as possible before pruning. This works with cycles as well as chains.
function traversal(neighbors) {
  const remaining = new Set(neighbors.keys())
  const order = []
  while (remaining.size) {
    let best = -1,
      links = -1
    for (const i of remaining) {
      const count = [...neighbors[i]].filter((j) => !remaining.has(j)).length
      if (count > links || (count === links && neighbors[i].size > neighbors[best].size)) {
        best = i
        links = count
      }
    }
    if (order.length && !links) return null
    remaining.delete(best)
    order.push(best)
  }
  return order
}

/**
 * Rank one pose per view of the same coordinate model. Each constraint is
 * [viewIndex, viewIndex, rotation in degrees]. Pose indices and angle arrays
 * retain the caller's order. Scores rank this group only, not probabilities.
 */
export function rankJoint(views, constraints) {
  if (!Array.isArray(views) || views.length < 2) return failure('请至少选择同一结构的两个视图。')
  if (!Array.isArray(constraints) || !constraints.length) return failure('请填写图中标注的相对转角。')
  const n = views.length
  const neighbors = Array.from({ length: n }, () => new Set())
  for (let i = 0; i < n; i++) {
    if (!validView(views[i])) return failure('第 ' + (i + 1) + ' 幅图缺少可用视角，请重新框选。')
  }
  for (const edge of constraints) {
    if (!Array.isArray(edge) || edge.length !== 3) return failure('请指定两个视图和一个转角。')
    const [a, b, t] = edge
    if (![a, b].every((i) => Number.isInteger(i) && i >= 0 && i < n) || a === b)
      return failure('每个转角都需要对应两个不同的视图。')
    if (!Number.isFinite(t) || t < 0 || t > 180) return failure('请填写 0° 到 180° 之间的转角。')
    if (neighbors[a].has(b)) return failure('同一对视图只能指定一个转角。')
    neighbors[a].add(b)
    neighbors[b].add(a)
  }
  const order = traversal(neighbors)
  if (!order) return failure('请用转角连接所有视图。')

  const pose = (indices, i) => views[i].poses[indices[i]].r
  const rotation = (indices, [a, b]) => angle(pose(indices, a), pose(indices, b))
  const visited = new Set()
  let states = [{ indices: Array(n).fill(-1), loss: 0 }]
  let pruned = false
  for (const i of order) {
    const next = []
    const poses = views[i].poses
    const best = Math.max(...poses.map((p) => p.score))
    visited.add(i)
    const closing = constraints.filter(
      ([a, b]) => (i === a || i === b) && visited.has(a) && visited.has(b)
    )
    for (const state of states) {
      for (const [k, p] of poses.entries()) {
        const indices = state.indices.slice()
        indices[i] = k
        let loss = state.loss + (1 - p.score / best) / n
        for (const edge of closing) {
          // Smooth and bounded: an inconsistent label should have limited influence.
          const x = (rotation(indices, edge) - edge[2]) / tolerance
          loss += ((weight / constraints.length) * (x * x)) / (1 + x * x)
        }
        next.push({ indices, loss })
      }
    }
    next.sort((a, b) => a.loss - b.loss)
    if (next.length > width) pruned = true
    states = next.slice(0, width)
  }

  const solutions = []
  for (const { indices, loss } of states) {
    // Suppress repeated solutions if input cameras are almost identical.
    if (solutions.some((s) => views.every((_, i) => angle(pose(indices, i), pose(s.indices, i)) < 8)))
      continue
    const angles = constraints.map((e) => rotation(indices, e))
    const errors = angles.map((a, j) => Math.abs(a - constraints[j][2]))
    solutions.push({ indices, angles, errors, score: 1 - loss / (1 + weight) })
    if (solutions.length === 3) break
  }

  const messages = []
  if (solutions[0].errors.some((e) => e > tolerance))
    messages.push('首选组合与标注相差超过 15°，请核对视图和角度。')
  else if (solutions.length > 1 && solutions[0].score - solutions[1].score < 0.01)
    messages.push('多组视角得分接近，请对照原图确认朝向。')
  if (pruned) messages.push('组合较多，仅保留了部分候选。')
  return { solutions, warning: messages.join('') }
}
