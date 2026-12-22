import { estimate, loadStructure } from './structure.js'
import { foreground, visualScore } from './paper-visual.js'
import { candidateIds, rankCandidates } from './paper-rank.js'

// Runs on a single clicked panel or the optional whole document. Requests contain just
// accessions. Reuse the backbone, release the heavyweight NGL structures.
export async function comparePanels(panels, signal, progress, refresh, shared) {
  const cache = new Map()
  const jobs = panels
    .filter((p) => !p.manual && !p.corrected && !p.inference && candidateIds(p.match).length)
    .sort((a, b) => Number(!!a.id) - Number(!!b.id) || Number(a.match.blocked) - Number(b.match.blocked))
  async function coordinates(id) {
    if (shared?.has(id)) return shared.get(id)
    if (!cache.has(id)) {
      if (cache.size >= 16) return
      cache.set(
        id,
        (async () => {
          const model = await loadStructure(id, signal)
          try {
            const step = Math.ceil(model.points.length / 4000)
            const em = model.structure.extraData?.cif?.categories?.em_3d_reconstruction
            const resolution = em?.getField('resolution')?.float(0) || model.structure.header?.resolution
            const cloud = {
              resolution,
              points: model.points.filter((_, i) => i % step === 0),
              title: String(model.structure.title || '').slice(0, 360)
            }
            if (shared && shared.size < 16) shared.set(id, cloud)
            return cloud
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
    const mask = p.focus && foreground(p.thumbnail)
    // Two downloads at a time. Fitting runs off the UI thread.
    for (let j = 0; j < ids.length; j += 2) {
      const chunk = await Promise.all(
        ids.slice(j, j + 2).map(async (id) => {
          const pointCloud = await coordinates(id)
          signal.throwIfAborted()
          if (!pointCloud) return
          try {
            const pose = await estimate(pointCloud, p.thumbnail, p.style, signal)
            const v = visualScore(pointCloud.points, pose, p.style, mask)
            return { id, title: pointCloud.title, resolution: pointCloud.resolution, ...v }
          } catch {
            signal.throwIfAborted()
          }
        })
      )
      rows.push(...chunk.filter(Boolean))
    }
    signal.throwIfAborted()
    if (p.corrected) continue
    const comparison = rankCandidates(
      p.focus ? { ...m, caption: p.focus.scope, figureWeights: p.focus.weights } : m,
      rows,
      all.length
    )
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

// Resolution is a useful discriminator only if the caption names a
// single experimental resolution and all candidates supplied a value.
function resolutionMatch(caption, rows, count) {
  const values = new Set(
    [...(caption || '').matchAll(/\b(\d\.\d{1,3})\s*Å\s*(?:resolution|cryo-?EM|map)/gi)].map((m) =>
      Number(m[1])
    )
  )
  if (values.size !== 1 || rows.length !== count || rows.some((r) => !(r.resolution > 0))) return
  const matched = rows.filter((r) => Math.abs(r.resolution - [...values][0]) < 0.005)
  if (matched.length === 1 && matched[0].fit >= 0.28) return matched[0]
}

// Rank only this figure's candidates. Never count a preview as an automatic
// assignment, even when the user chooses to inspect it repeatedly.
export async function clickSuggestion(panel, signal, shared) {
  if (panel.suggestion) return panel.suggestion
  const ids = panel.compareIds
  if (!ids?.length) return
  const m = panel.match
  let comparison = m.comparison
  if (!comparison || !ids.every((id) => comparison.ranked.some((r) => r.id === id))) {
    const match = {
      ...m,
      choices: m.choices.filter((c) => ids.includes(c.id)),
      captionIds: ids.filter((id) => m.captionIds?.includes(id)),
      deposits: ids.filter((id) => !m.captionIds?.includes(id))
    }
    await comparePanels(
      [{ ...panel, match }],
      signal,
      () => {},
      () => {},
      shared
    )
    signal.throwIfAborted()
    comparison = match.comparison
    m.comparison = comparison
  }
  const ranked = comparison?.ranked.filter((r) => ids.includes(r.id) && !r.conflict) || []
  const resolution = resolutionMatch(panel.focus?.scope || m.fullCaption, ranked, ids.length)
  const first = resolution || ranked.find((r) => r.fit >= 0.45)
  if (!first) return
  // Avoid giving a partial candidate search the same weight as an explicit caption.
  if (panel.focus && !resolution) {
    const runnerUp = ranked.find((r) => r.id !== first.id)
    if (
      !panel.focus.explicit &&
      (comparison.ranked.length !== ids.length ||
        (runnerUp && first.score - runnerUp.score < 0.035) ||
        (panel.focus.truncated && first.id !== panel.focus.ids[0]) ||
        (panel.focus.secondary && first.id !== panel.focus.ids[0]))
    )
      return
  }
  panel.suggestion = {
    ...m.choices.find((c) => c.id === first.id),
    source: resolution ? '图注与实验分辨率' : '图注与外形推测',
    caption: m.caption,
    figure: m.figure
  }
  return panel.suggestion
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
