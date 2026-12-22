// Local observations stay separate from curated rows and never seed a different PDF.
import { normalizeId } from './pdb.js'
import { conflicts } from './paper-evidence.js'
const key = 'figorbit.figure-library.2'
const limit = 750
const floors = { printed: 0.5, single: 0.59, ranked: 0.62 }
function clean(row) {
  if (!row || typeof row !== 'object') return
  const { doi, sha, page, figure, rect, ids, fit, reason, time } = row
  if (
    typeof doi !== 'string' ||
    !/^10\.\d{4,9}\/[-a-z0-9.():_]{2,135}$/.test(doi) ||
    typeof sha !== 'string' ||
    !/^[0-9a-f]{64}$/.test(sha) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    typeof figure !== 'string' ||
    !/^\d{1,3}[a-z]?$/i.test(figure) ||
    !Array.isArray(rect) ||
    rect.length !== 4 ||
    !rect.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) ||
    rect[2] < 0.001 ||
    rect[3] < 0.001 ||
    rect[0] + rect[2] > 1.00001 ||
    rect[1] + rect[3] > 1.00001 ||
    !Array.isArray(ids) ||
    ids.length !== 1 ||
    typeof ids[0] !== 'string' ||
    !ids[0] ||
    normalizeId(ids[0]) !== ids[0] ||
    typeof reason !== 'string' ||
    !Object.hasOwn(floors, reason) ||
    !Number.isFinite(fit) ||
    fit < floors[reason] ||
    fit > 1 ||
    !Number.isSafeInteger(time) ||
    time < 1
  )
    return
  return { doi, sha, page, figure, rect, ids, fit, reason, time }
}
// Chrome's sandbox has an opaque origin. The parent grants this one image
// a scoped store, never access to its own extension APIs or other papers.
let imageStore
export function attachImageStore(sha, records, origin) {
  if (
    !/^[0-9a-f]{64}$/.test(sha) ||
    !Array.isArray(records) ||
    !/^chrome-extension:\/\/[a-p]{32}$/.test(origin)
  )
    return
  imageStore = { sha, origin, rows: records.map(clean).filter((r) => r?.sha === sha) }
}
export function storeImageRows(sha, records) {
  if (!Array.isArray(records) || records.length > 100) return
  const next = records.map(clean)
  if (next.some((r) => !r || r.sha !== sha || r.page !== 1)) return
  const rows = observations().filter((r) => r.sha !== sha)
  localStorage.setItem(key, JSON.stringify([...rows, ...next].slice(-limit)))
}
export function observations() {
  if (imageStore) return imageStore.rows
  try {
    const rows = JSON.parse(localStorage.getItem(key))
    return Array.isArray(rows) ? rows.slice(-limit).map(clean).filter(Boolean) : []
  } catch {
    return []
  }
}
export function localPapers() {
  const groups = new Map()
  for (const v of observations().reverse()) {
    if (!groups.has(v.sha))
      groups.set(v.sha, { doi: v.doi, sha: v.sha, title: v.doi, local: true, views: [] })
    const p = groups.get(v.sha)
    if (p.doi === v.doi) p.views.push(v)
  }
  return [...groups.values()]
}
export const localPaper = (sha) => sha && localPapers().find((p) => p.sha === sha)
export function clearLibrary() {
  try {
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
function rewrite(sha, p, add) {
  try {
    const rect = p.rect.map((x, i) => +(x / (i % 2 ? p.rec.height : p.rec.width)).toFixed(6))
    const rows = observations().filter(
      (r) =>
        r.sha !== sha || r.page !== p.rec.number || r.rect.some((x, i) => Math.abs(x - rect[i]) > 0.0009)
    )
    if (add) {
      const row = clean({
        ...add,
        rect,
        sha,
        page: p.rec.number,
        figure: p.match.figure,
        time: Date.now()
      })
      if (!row) return false
      rows.push(row)
    }
    if (imageStore) {
      if (sha !== imageStore.sha) return false
      imageStore.rows = rows
      window.parent.postMessage({ type: 'figorbit:records', records: rows }, imageStore.origin)
    } else localStorage.setItem(key, JSON.stringify(rows.slice(-limit)))
    return true
  } catch {
    return false
  }
}
export const forgetPanel = (sha, p) => rewrite(sha, p)
export function rememberPanel(sha, p, id, result) {
  const { focus: f, match: m } = p
  if (
    !sha ||
    !f ||
    p.inference ||
    p.atlas ||
    p.ai ||
    p.manual ||
    p.corrected ||
    p.overlay?.length ||
    m.blocked ||
    result.failed.length ||
    result.prediction ||
    !result.aligned ||
    !f.primary.includes(id) ||
    f.comparison ||
    f.secondary ||
    (m.recovered && !f.explicit) ||
    f.truncated ||
    m.captionIds?.some((code) => code !== id) ||
    /多结构比较/.test(m.reason) ||
    !f.scope ||
    !m.figure ||
    /冲突|叠合|组合模型|参考模型/.test(m.reason) ||
    conflicts(f.scope, result.title || '', true)
  )
    return false
  const fit = result.visualFit
  let reason
  if (f.explicit && f.ids[0] === id && f.gap > 0) reason = 'printed'
  else if (
    f.primary.length === 1 &&
    f.total === 1 &&
    (m.deposits?.includes(id) || p.suggestion?.source === '论文 DOI 与图注')
  )
    reason = 'single'
  else {
    const rows = m.comparison?.ranked || []
    const [a, b] = rows
    if (
      !b ||
      f.total !== rows.length ||
      !f.ids.every((x) => rows.some((r) => r.id === x)) ||
      a.id !== id ||
      a.conflict ||
      a.score - b.score < 0.07 ||
      a.fit < 0.62 ||
      !(a.keys.length || (f.gap >= 3 && f.ids[0] === id)) ||
      a.fit < b.fit - 0.018
    )
      return false
    reason = 'ranked'
  }
  if (!(fit >= floors[reason])) return false
  return rewrite(sha, p, { doi: f.doi, ids: [id], reason, fit: +fit.toFixed(4) })
}
