import { estimate, loadStructure } from './structure.js'
import { candidateIds, rankCandidates, projection } from './paper-rank.js'

// A user explicitly starts one run per document. Downloads contain just
// accessions. Reuse the backbone, release the heavyweight NGL structures.
export async function comparePanels(panels, signal, progress, refresh) {
  const cache = new Map()
  const jobs = panels
    .filter((p) => !p.manual && !p.corrected && candidateIds(p.match).length)
    .sort((a, b) => Number(!!a.id) - Number(!!b.id) || Number(a.match.blocked) - Number(b.match.blocked))
  async function coordinates(id) {
    if (!cache.has(id)) {
      if (cache.size >= 16) return
      cache.set(
        id,
        (async () => {
          const model = await loadStructure(id, signal)
          try {
            const step = Math.ceil(model.points.length / 4000)
            return {
              points: model.points.filter((_, i) => i % step === 0),
              title: String(model.structure.title || '').slice(0, 360)
            }
          } finally {
            model.structure.dispose()
          }
        })().catch(() => null)
      )
    }
    return cache.get(id)
  }
  let checked = 0,
    linked = 0,
    missing = 0
  for (const [index, p] of jobs.entries()) {
    signal.throwIfAborted()
    progress(index + 1, jobs.length)
    const m = p.match,
      all = candidateIds(m)
    const ids = all.slice(0, 5)
    const rows = []
    // Two downloads at a time. Fitting runs off the UI thread.
    for (let j = 0; j < ids.length; j += 2) {
      const chunk = await Promise.all(
        ids.slice(j, j + 2).map(async (id) => {
          const pointCloud = await coordinates(id)
          signal.throwIfAborted()
          if (!pointCloud) return
          try {
            const pose = await estimate(pointCloud, p.thumbnail, p.style, signal)
            const v = projection(pointCloud.points, pose, p.style === 'surface')
            return { id, title: pointCloud.title, ...v }
          } catch {
            signal.throwIfAborted()
          }
        })
      )
      rows.push(...chunk.filter(Boolean))
    }
    signal.throwIfAborted()
    if (p.corrected) continue
    const comparison = rankCandidates(m, rows, all.length)
    m.comparison = comparison
    if (rows.length) checked++
    if (rows.length !== all.length) missing++
    if (!p.id && comparison.selected) {
      p.id = m.id = comparison.selected
      const c = m.choices.find((c) => c.id === p.id)
      m.source = '三维投影与图注'
      m.snippet = c.snippet
      m.reason = ''
      linked++
    }
    refresh(p)
  }
  return { checked, linked, missing, total: jobs.length }
}

export function drawRanking(panel, el, select) {
  const data = panel.match.comparison
  el.hidden = !data
  el.replaceChildren()
  if (!data) return
  const text = document.createElement('small')
  text.textContent =
    (panel.match.source === '三维投影与图注'
      ? '投影与图注支持 ' + panel.match.id
      : panel.match.id
        ? '保留原文关联'
        : data.reason) + ' · 轮廓相似度不代表正确概率'
  el.append(text)
  const list = document.createElement('div')
  if (data.ranked.length) {
    const original = document.createElement('div')
    const crop = panel.thumbnail.cloneNode()
    crop.getContext('2d').drawImage(panel.thumbnail, 0, 0)
    original.append(crop, '原图')
    list.append(original)
  }
  for (const r of data.ranked) {
    const b = document.createElement('button')
    b.type = 'button'
    b.title = [
      r.id,
      r.title,
      r.keys.length ? '图注与条目共有 ' + r.keys.join(', ') : '',
      r.conflict ? '结构描述冲突' : ''
    ]
      .filter(Boolean)
      .join(' · ')
    b.onclick = () => select(r.id)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = r.side
    const ctx = canvas.getContext('2d'),
      im = ctx.createImageData(r.side, r.side)
    for (let i = 0; i < r.preview.length; i++) if (r.preview[i]) im.data.set([81, 70, 192, 255], i * 4)
    ctx.putImageData(im, 0, 0)
    const label = document.createElement('b')
    label.textContent = r.id
    const fit = document.createElement('small')
    fit.textContent = Math.round(100 * r.fit) + '%'
    b.append(canvas, label, fit)
    list.append(b)
  }
  el.append(list)
}
