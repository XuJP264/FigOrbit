import { normalizeId } from './pdb.js'
import { conflicts } from './paper-evidence.js'

// Candidate generation stays separate from scoring. Only use identifiers
// extracted from this document. Never issue a request based on a glyph alone.
export function candidateIds(m) {
  const scope = [m.id, ...(m.captionIds || []), ...(m.deposits || [])]
  const known = new Set(m.choices.map((c) => c.id))
  for (const c of m.choices) if (!/全文提及|本页提及/.test(c.source)) scope.push(c.id)
  if (!scope.some(Boolean)) scope.push(...m.choices.map((c) => c.id))
  return [...new Set(scope.filter((id) => id && known.has(id) && normalizeId(id) === id))]
}

// Reward discriminating matches to a ligand, construct, subunit, state or
// mutant in the caption. Generic shared title words contribute nothing.
function terms(s) {
  return new Set(
    (s || '')
      .normalize('NFKC')
      .toLowerCase()
      .match(/[a-z]+[\da-z]*|\d+(?:\.\d+)?/g)
      ?.filter(
        (t) =>
          t.length >= 3 &&
          !/^(?:and|the|for|with|from|are|this|these|that|bound|human|structure|structures|model|complex|protein|cryo|crystal|chain|figure|shown|ribbon|cartoon|form|domain|state|subunit|reconstruction|resolution|map|type|wild|molecular|surface|overall|density|representation|pdb|view|openly)$/.test(
            t
          )
      ) || []
  )
}
export function rankCandidates(m, rows, total) {
  const titleSets = rows.map((x) => terms(x.title))
  const context = [m.heading, m.caption].filter(Boolean).join(' ')
  const seen = terms(context)
  const ranked = rows
    .map((row, i) => {
      const keys = [...titleSets[i]].filter(
        (t) => seen.has(t) && !titleSets.some((s, j) => j !== i && s.has(t))
      )
      const bonus = Math.min(
        0.11,
        keys.reduce((n, k) => n + (/\d/.test(k) || k.length > 5 ? 0.075 : 0.04), 0)
      )
      const conflict = conflicts(context, row.title, true)
      const prior = Math.min(0.16, Math.max(0, (m.figureWeights?.[row.id] || 1) - 1) * 0.028)
      const score =
        row.fit + prior + bonus + (m.captionIds?.includes(row.id) ? 0.025 : 0) - (conflict ? 0.2 : 0)
      return { ...row, score, keys, conflict }
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  const [first, second] = ranked
  let reason
  if (!first) reason = '坐标或图像不可用'
  else if (total !== ranked.length) reason = '候选未全部比对'
  else if (m.blocked || /叠合|冲突|预测|组合|参考模型|多个构象/.test(m.reason))
    reason = m.reason || '图文证据冲突'
  else if (!m.figure || !m.caption) reason = '缺少对应图注'
  else if (first.conflict) reason = '结构描述冲突'
  else if (!second) reason = '仅有一个候选'
  else if (first.fit < 0.62 || first.fit < second.fit - 0.018) reason = '投影匹配不足'
  else if (first.score - second.score < 0.057 || (!first.keys.length && first.fit - second.fit < 0.074))
    reason = '候选过于相似'
  else if (!first.keys.length && !m.captionIds?.includes(first.id) && !m.deposits?.includes(first.id))
    reason = '缺少存档支持'
  else if (m.multiple && /comparison|versus|superpos|overlay/i.test(context) && !first.keys.length)
    reason = '多结构比较'
  return { ranked, reason: reason || '', selected: reason ? '' : first.id }
}

// Rasterize the returned pose in the 112px coordinate frame of register().
// The fit is its symmetric soft overlap without entry-specific domain colors.
// Keeping identical poses for the evidence card and scoring prevents a silent
// second search from changing the view the reader is shown.
export function projection(points, { center, poses: [pose] }, surface) {
  const side = 112,
    preview = new Uint8Array(side * side)
  const { r, s, x, y, score } = pose
  const radius = Math.max(1.6, s * (surface ? 3.85 : 2.45))
  for (let i = 0; i < points.length; i += Math.ceil(points.length / 2000)) {
    const p = points[i],
      a = p[0] - center[0],
      b = p[1] - center[1],
      c = p[2] - center[2]
    const u = x + s * (r[0] * a + r[1] * b + r[2] * c)
    const v = y - s * (r[3] * a + r[4] * b + r[5] * c)
    for (let j = Math.max(0, Math.ceil(v - radius)); j <= Math.min(side - 1, v + radius); j++) {
      const d = Math.sqrt(Math.max(0, radius * radius - (v - j) ** 2))
      for (let k = Math.max(0, Math.ceil(u - d)); k <= Math.min(side - 1, u + d); k++)
        preview[j * side + k] = 1
    }
  }
  return { preview, side, fit: Math.min(1, 2 * score) }
}
