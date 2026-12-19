import { angle } from './match.js'
import { inferColors } from './colors.js'
import { rankJoint } from './joint.js'

// Keep the independent candidates untouched. Each configuration always assigns
// a single camera to a view, including the common B of an A-B-C sequence.
export const letter = (i) => String.fromCharCode(65 + i)
export function planViews(results, angles) {
  if (!results.length || results.some((r) => !r.poses?.length))
    throw Error('缺少估计视角，请重新选取结构图。')
  if (angles.length !== results.length - 1) throw Error('请填写每两个相邻视图之间的转角。')
  const edges = angles.map((a, i) => [i, i + 1, a])
  const independent = results.map(() => 0)
  const options = []
  let warning = ''
  if (edges.length) {
    const joint = rankJoint(results, edges)
    if (!joint.solutions.length) throw Error(joint.warning)
    warning = joint.warning
    options.push({ name: '联合推荐', indices: joint.solutions[0].indices })
    options.push({ name: '独立首选', indices: independent })
    for (const s of joint.solutions.slice(1)) {
      if (s.indices.some(Boolean))
        options.push({ name: '备选组合 ' + (options.length - 1), indices: s.indices })
    }
  } else {
    results[0].poses.forEach((_, i) => options.push({ name: '候选 ' + (i + 1), indices: [i] }))
    const [a, b] = results[0].poses
    if (b && b.score >= a.score * 0.99) warning = '多个朝向的轮廓接近，请核对背面与正面。'
  }
  for (const option of options) {
    const r = (i) => results[i].poses[option.indices[i]].r
    option.edges = edges.map(([a, b, target]) => {
      const value = angle(r(a), r(b))
      return { target, value, error: Math.abs(value - target), name: letter(a) + '–' + letter(b) }
    })
  }
  return { options, warning }
}

export function pixels(canvas) {
  return canvas
    .getContext('2d', { willReadFrequently: true })
    .getImageData(0, 0, canvas.width, canvas.height)
}

export function makeSession(model, items, results, angles) {
  if (items.length !== results.length || items.some((item) => item.id !== model.id))
    throw Error('联合匹配需要同一 PDB 和同一构象。')
  const defaults = model.groups.map((g) => g.baseColor ?? g.color)
  const { options, warning } = planViews(results, angles)
  const colors = (index) => {
    const option = options[index]
    if (!option.palette)
      option.palette = inferColors({
        points: model.points,
        defaults,
        views: items.map((v, i) => ({
          image: pixels(v.canvas),
          surface: v.style === 'surface',
          pose: results[i].poses[option.indices[i]],
          center: results[i].center,
          hues: results[i].colored ? model.groups.map((g) => g.hue) : []
        }))
      })
    return option.palette
  }
  return {
    items,
    results,
    model,
    defaults,
    options,
    colors,
    warning,
    choice: 0,
    auto: true,
    edits: defaults.map(() => ({}))
  }
}

// Export a compact audit trail, not input images, private filenames or PDF text.
// The MVSJ export separately captures any edits to the live camera.
export function analysisData(session) {
  const { items, results, model, options, choice, auto } = session
  const option = options[choice],
    colors = session.colors(choice)
  return {
    schema: 'FigOrbit/0.3',
    pdb: model.id,
    method: option.name,
    warning: warnings(session).join(' '),
    angles: option.edges,
    views: items.map((v, i) => ({
      id: letter(i),
      style: v.style,
      quality: v.quality,
      page: v.page,
      figure: v.figure,
      selected: option.indices[i],
      center: results[i].center,
      candidates: results[i].poses
    })),
    paletteMode: auto ? 'estimated' : 'default',
    groups: model.groups.map((g, i) => ({
      name: g.name,
      chain: g.chain,
      shown: g.color,
      ...(session.edits?.[i]?.color ? { manualColor: true } : {}),
      ...(session.edits?.[i]?.name ? { manualLabel: true } : {}),
      default: session.defaults[i],
      estimate: colors[i]
    }))
  }
}

export function warnings(session) {
  const { items, options, choice, warning } = session
  const issues = []
  items.forEach((v, i) => {
    if (v.quality?.level !== 'ok' && v.quality) issues.push(letter(i) + ' · ' + v.quality.reason)
  })
  if (options[choice].edges.some((e) => e.error > 15))
    issues.push('当前组合与标注相差超过 15°，请核对构象与转角。')
  else if (choice === 0 && warning) issues.push(warning)
  if (items.length > 1 && choice !== 1) {
    const differences = options[choice].indices.map((index, i) => {
      const poses = session.results[i].poses
      return angle(poses[0].r, poses[index].r)
    })
    const moved = differences.flatMap((d, i) =>
      d >= 90 ? [letter(i) + ' 偏转 ' + d.toFixed(1) + '°'] : []
    )
    if (moved.length)
      issues.push(
        '相对独立首选，' + moved.join('、') + '。请切换方案核对正反面，即使转角相符也可能翻面。'
      )
  }
  return issues
}
